import { localDate } from '@mullu/core';
import type {
  Book,
  History,
  MonthRecords,
  NewRecord,
  SearchResult,
  Spending,
} from '@mullu/schemas';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { ReactNode } from 'react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ApiError, call } from './api';
import { isOffline, keepBook, updateOutbox, useOutbox, useSending } from './offline';
import type { Unsent } from './outbox';
import { add, discard as discardFrom, ownerOf, retry, withUnsent } from './outbox';
import { useText } from './text';

export interface Toast {
  message: string;
  undo?: (() => void) | undefined;
  error?: boolean;
}
interface BookValue {
  book: Book;
  /** Sends a change. False when it failed; the reason is already on screen. */
  change: (method: string, path: string, body?: unknown, done?: Toast) => Promise<boolean>;
  saving: boolean;
  toast: Toast | null;
  dismiss: () => void;
  /** Records that wait for a connection. They are not in `book` yet. */
  unsent: Unsent[];
  discard: (id: string) => void;
  sendAgain: (id: string) => void;
}

/** A new record can wait on this device, so a weak signal is given less time. */
const PATIENCE = 6000;
const Context = createContext<BookValue | null>(null);

/** The records of one month. A change marks every month as out of date. */
export const useMonth = (month: string, only: { account?: string; category?: string } = {}) => {
  const query = new URLSearchParams({ month, ...only }).toString();
  return useQuery({
    queryKey: ['records', query],
    queryFn: () => call<MonthRecords>('GET', `/records?${query}`),
  });
};

/** Every month with records, the newest first, more of them on request. */
export const useHistory = (account?: string) =>
  useInfiniteQuery({
    queryKey: ['records', 'history', account],
    queryFn: ({ pageParam }) => {
      const query = new URLSearchParams({
        ...(account ? { account } : {}),
        ...(pageParam ? { before: pageParam } : {}),
      });
      return call<History>('GET', `/history?${query.toString()}`);
    },
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.before,
  });

/** Records of any date. Kept with the months, so a change updates both. */
export const useSearch = (text: string) =>
  useQuery({
    queryKey: ['records', 'search', text],
    queryFn: () => call<SearchResult>('GET', `/search?${new URLSearchParams({ text }).toString()}`),
    enabled: text !== '',
    placeholderData: keepPreviousData,
  });

/** Where the money went. The last answer stays on screen while another month loads. */
export const useSpending = (month: string, category?: string) => {
  const query = new URLSearchParams({ month, ...(category ? { category } : {}) }).toString();
  return useQuery({
    queryKey: ['spending', category, query],
    queryFn: () => call<Spending>('GET', `/spending?${query}`),
    placeholderData: keepPreviousData,
  });
};

export const useBookQuery = () =>
  useQuery({
    queryKey: ['book'],
    queryFn: async () => {
      try {
        return await call('GET', '/book');
      } catch (error) {
        // What others can see on this device ends with the session.
        if (error instanceof ApiError && error.code === 'signed-out') keepBook(null);
        throw error;
      }
    },
    retry: (count, error) =>
      error instanceof ApiError && error.code === 'offline' && !isOffline() && count < 2,
  });

export function BookProvider({ book: saved, children }: { book: Book; children: ReactNode }) {
  const client = useQueryClient();
  const { t } = useText();
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const busy = useRef(false);
  const owner = ownerOf(saved);
  const unsent = useOutbox(owner);

  // A kept book can be from another day.
  const now = localDate(new Date(), saved.workspace.timeZone);
  const book = useMemo(
    () => withUnsent(now > saved.today ? { ...saved, today: now } : saved, unsent),
    [saved, now, unsent],
  );
  useEffect(() => keepBook(saved), [saved]);

  const refresh = useCallback(() => {
    for (const key of ['book', 'records', 'rule', 'spending'])
      void client.invalidateQueries({ queryKey: [key] });
  }, [client]);
  useSending(saved, refresh);
  const discard = useCallback((id: string) => {
    updateOutbox((list) => discardFrom(list, id));
  }, []);
  const sendAgain = useCallback((id: string) => {
    updateOutbox((list) => retry(list, id));
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 7000);
    return () => clearTimeout(timer);
  }, [toast]);

  const change = useCallback<BookValue['change']>(
    async (method, path, body, done) => {
      if (busy.current) return false; // A double tap must not save twice.
      busy.current = true;
      setSaving(true);
      const canWait = method === 'POST' && path === '/records';
      try {
        // An older read still on its way must not replace the answer to this change.
        await client.cancelQueries({ queryKey: ['book'] });
        client.setQueryData(
          ['book'],
          await call(method, path, body, canWait ? PATIENCE : undefined),
        );
        void client.invalidateQueries({ queryKey: ['records'] });
        void client.invalidateQueries({ queryKey: ['rule'] });
        void client.invalidateQueries({ queryKey: ['spending'] });
        setToast(done ?? null);
        return true;
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'unexpected';
        const record = body as NewRecord;
        if (canWait && code === 'offline' && updateOutbox((list) => add(list, owner, record))) {
          const undo = () => {
            setToast({ message: t('unsent.deleted') });
            discard(record.id);
          };
          setToast({ message: t('unsent.kept'), undo });
          return true;
        }
        setToast({ message: t(`error.${code}`), error: true });
        if (code === 'signed-out') await client.invalidateQueries({ queryKey: ['book'] });
        return false;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [client, t, owner, discard],
  );

  const dismiss = useCallback(() => setToast(null), []);

  const value = useMemo(
    () => ({ book, change, saving, toast, dismiss, unsent, discard, sendAgain }),
    [book, change, saving, toast, dismiss, unsent, discard, sendAgain],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useBook() {
  const value = useContext(Context);
  if (!value) throw new Error('BookProvider is missing');
  return value;
}
