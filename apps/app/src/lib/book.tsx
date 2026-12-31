import type { Book, MonthRecords } from '@mullu/schemas';
import { useQuery, useQueryClient } from '@tanstack/react-query';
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
}
const Context = createContext<BookValue | null>(null);

/** The records of one month. A change marks every month as out of date. */
export const useMonth = (month: string, account?: string) =>
  useQuery({
    queryKey: ['records', month, account],
    queryFn: () =>
      call<MonthRecords>('GET', `/records?month=${month}${account ? `&account=${account}` : ''}`),
  });

export const useBookQuery = () =>
  useQuery({
    queryKey: ['book'],
    queryFn: () => call('GET', '/book'),
    retry: (count, error) => error instanceof ApiError && error.code === 'offline' && count < 2,
  });

export function BookProvider({ book, children }: { book: Book; children: ReactNode }) {
  const client = useQueryClient();
  const { t } = useText();
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const busy = useRef(false);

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
      try {
        // An older read still on its way must not replace the answer to this change.
        await client.cancelQueries({ queryKey: ['book'] });
        client.setQueryData(['book'], await call(method, path, body));
        void client.invalidateQueries({ queryKey: ['records'] });
        void client.invalidateQueries({ queryKey: ['rule'] });
        setToast(done ?? null);
        return true;
      } catch (error) {
        const code = error instanceof ApiError ? error.code : 'unexpected';
        setToast({ message: t(`error.${code}`), error: true });
        if (code === 'signed-out') await client.invalidateQueries({ queryKey: ['book'] });
        return false;
      } finally {
        busy.current = false;
        setSaving(false);
      }
    },
    [client, t],
  );

  const dismiss = useCallback(() => setToast(null), []);

  const value = useMemo(
    () => ({ book, change, saving, toast, dismiss }),
    [book, change, saving, toast, dismiss],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useBook() {
  const value = useContext(Context);
  if (!value) throw new Error('BookProvider is missing');
  return value;
}
