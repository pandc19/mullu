import type { Book, ErrorCode, NewRecord } from '@mullu/schemas';

/*
 * Records that could not be sent yet (ADR-0004). Each has its own ID, so sending one twice saves it
 * once. These functions only work on the list; offline.ts keeps it and sends it.
 */

export interface Unsent {
  record: NewRecord;
  /** Who typed it. It is never sent for somebody else. */
  owner: string;
  /** Deleted before it was sent. The server may have it already, if only its answer was lost. */
  deleted?: boolean;
  /** Why the server refused it. It waits for the user. */
  problem?: ErrorCode;
}

export const ownerOf = (book: Pick<Book, 'user' | 'workspace'>) =>
  `${book.workspace.id} ${book.user.email}`;

const without = (list: Unsent[], id: string) => list.filter((u) => u.record.id !== id);

export const add = (list: Unsent[], owner: string, record: NewRecord): Unsent[] => [
  ...without(list, record.id),
  { record, owner },
];

export const discard = (list: Unsent[], id: string): Unsent[] =>
  list.map((u) => (u.record.id === id ? { record: u.record, owner: u.owner, deleted: true } : u));

/** The server answered. What the user did to it in the meantime still has to be sent. */
export function answered(list: Unsent[], sent: Unsent, problem?: ErrorCode): Unsent[] {
  const now = list.find((u) => u.record.id === sent.record.id);
  if (!now || !!now.deleted !== !!sent.deleted) return list;
  if (!problem || sent.deleted) return without(list, sent.record.id);
  return list.map((u) => (u === now ? { ...u, problem } : u));
}

export const retry = (list: Unsent[], id: string): Unsent[] =>
  list.map((u) => (u.record.id === id ? { record: u.record, owner: u.owner } : u));

/** What the book must not ask for again: a month that somebody paid, in a record still unsent. */
export function withUnsent(book: Book, list: Unsent[]): Book {
  const paid = new Set(
    list.flatMap(({ record }) =>
      record.type !== 'transfer' && record.payer
        ? [`${record.payer.id} ${record.payer.month}`]
        : [],
    ),
  );
  if (!paid.size) return book;
  return {
    ...book,
    payers: book.payers.map((p) => ({
      ...p,
      waiting: p.waiting.filter((month) => !paid.has(`${p.id} ${month}`)),
      next: p.next && paid.has(`${p.id} ${p.next}`) ? null : p.next,
    })),
  };
}
