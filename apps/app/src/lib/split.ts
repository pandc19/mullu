import { formatMinor, newId, parseMinor, splitAmount, sum } from '@mullu/core';
import type { Share } from '@mullu/schemas';

/** How an expense is being split, before it is saved. The amounts come from `partsOf`. */
export interface Split {
  /** `typed` is null while the person pays the same as the others. */
  people: { id: string; name: string; typed: string | null }[];
  /** The user pays a part too. */
  mine: boolean;
}
export const noSplit: Split = { people: [], mine: true };

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export const isIn = (split: Split, name: string) => split.people.some((p) => same(p.name, name));

/** Adds a person, or takes them out. */
export const toggle = (split: Split, name: string): Split => ({
  ...split,
  people: isIn(split, name)
    ? split.people.filter((p) => !same(p.name, name))
    : [...split.people, { id: newId(), name: name.trim(), typed: null }],
});

/** What each one pays, and the user. Null when it does not add up. */
export function partsOf(split: Split, total: bigint): { shares: Share[]; mine: bigint } | null {
  const typed = split.people.map((p) => (p.typed === null ? null : parseMinor(p.typed)));
  if (typed.includes(undefined)) return null;
  const parts = splitAmount(total, typed as (bigint | null)[], split.mine);
  return (
    parts && {
      shares: split.people.map(({ id, name }, i) => ({
        id,
        name,
        amount: String(parts.parts[i]),
      })),
      mine: parts.mine,
    }
  );
}

/** A split that was saved, to change it. Equal parts stay equal when somebody is added. */
export function splitFrom(shares: Share[], total: bigint): Split {
  const people: Share[] = [];
  for (const share of shares) {
    const at = people.findIndex((p) => same(p.name, share.name));
    // Somebody who paid a part and then did not has two.
    if (at < 0) people.push(share);
    else
      people[at] = {
        ...people[at]!,
        amount: String(BigInt(people[at]!.amount) + BigInt(share.amount)),
      };
  }
  if (!people.length) return noSplit;
  const even = (mine: boolean): Split => ({
    people: people.map(({ id, name }) => ({ id, name, typed: null })),
    mine,
  });
  for (const split of [even(true), even(false)])
    if (partsOf(split, total)?.shares.every((s, i) => s.amount === people[i]!.amount)) return split;
  return {
    people: people.map(({ id, name, amount }) => ({
      id,
      name,
      typed: formatMinor(BigInt(amount)).replaceAll(',', ''),
    })),
    mine: sum(people.map((p) => BigInt(p.amount))) < total,
  };
}
