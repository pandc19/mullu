import type { Book } from '@mullu/schemas';
import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { ApiError, call } from './api';
import type { Unsent } from './outbox';
import { answered, ownerOf } from './outbox';
import { recall, remember } from './storage';

/*
 * What this device keeps to work without a connection: the last book it saw, and the records it has
 * not sent. The native app will need its own storage; until then nothing is kept there.
 */

const BOOK = 'book';
const OUTBOX = 'unsent';

/** Another version of the app may read a book differently, and the name of its file changes. */
const version = () =>
  typeof document === 'undefined'
    ? ''
    : (document.querySelector<HTMLScriptElement>('script[src*="/_expo/"]')?.src ?? 'dev');

export const keepBook = (book: Book | null) =>
  remember(BOOK, book && JSON.stringify({ version: version(), book }));

export function keptBook(): Book | null {
  try {
    const kept = JSON.parse(recall(BOOK) ?? 'null') as { version: string; book: Book } | null;
    return kept?.version === version() ? kept.book : null;
  } catch {
    return null;
  }
}

export const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

/** Keeps the files of the app, so it opens without a connection. Only the built one has them. */
export function keepApp() {
  if (process.env.NODE_ENV !== 'production') return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  // Private browsing can refuse. The app then needs a connection to open, as before.
  navigator.serviceWorker.register('/sw.js').catch(() => undefined);
}

// ---------------------------------------------------------------------------

function read(text: string | null): Unsent[] {
  try {
    return JSON.parse(text ?? '[]') as Unsent[];
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  // Another tab changed it.
  if (typeof window !== 'undefined') window.addEventListener?.('storage', listener);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener?.('storage', listener);
  };
}

/** Always starts from what is kept, because another tab may have changed it. False when it can't. */
export function updateOutbox(change: (list: Unsent[]) => Unsent[]): boolean {
  const next = JSON.stringify(change(read(recall(OUTBOX))));
  remember(OUTBOX, next);
  listeners.forEach((listener) => listener());
  return recall(OUTBOX) === next;
}

/** What this person has not sent, the oldest first. */
export function useOutbox(owner: string): Unsent[] {
  const text = useSyncExternalStore(subscribe, () => recall(OUTBOX));
  return useMemo(() => read(text).filter((u) => u.owner === owner), [text, owner]);
}

let sending = false;
/** Sends what is waiting, one by one. True when the server took something. */
async function flush(owner: string): Promise<boolean> {
  if (sending) return false;
  sending = true;
  let sent = false;
  try {
    for (;;) {
      const next = read(recall(OUTBOX)).find((u) => u.owner === owner && !u.problem);
      if (!next) break;
      try {
        if (next.deleted) await call('POST', `/records/${next.record.id}/delete`);
        else await call('POST', '/records', next.record);
        updateOutbox((list) => answered(list, next));
        sent = true;
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'unexpected';
        // Nothing wrong with the record: try later, or after signing in.
        if (code === 'offline' || code === 'unexpected' || code === 'signed-out') break;
        updateOutbox((list) => answered(list, next, code));
      }
    }
  } finally {
    sending = false;
  }
  return sent;
}

const EVERY = 20_000;
/** Sends what is waiting when the app opens, when the signal comes back, and now and then. */
export function useSending(book: Book, onSent: () => void) {
  const owner = ownerOf(book);
  const waiting = useOutbox(owner).filter((u) => !u.problem).length;
  const send = useCallback(async () => {
    if (!isOffline() && (await flush(owner))) onSent();
  }, [owner, onSent]);
  useEffect(() => {
    if (!waiting || typeof window === 'undefined') return;
    const now = () => void send();
    now();
    const timer = setInterval(now, EVERY);
    window.addEventListener?.('online', now);
    window.addEventListener?.('focus', now);
    return () => {
      clearInterval(timer);
      window.removeEventListener?.('online', now);
      window.removeEventListener?.('focus', now);
    };
  }, [waiting, send]);
}
