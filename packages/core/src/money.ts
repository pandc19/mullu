/** Money is always an integer count of minor units (cents). Never a float. */
export type Minor = bigint;

/** Converts a spreadsheet number to cents. Tolerates float noise such as 34.48999999999999. */
export function minorFromNumber(value: number): Minor {
  if (!Number.isFinite(value)) throw new Error(`Not an amount: ${value}`);
  const cents = Math.round(value * 100);
  if (Math.abs(value * 100 - cents) > 1e-4) throw new Error(`More than two decimals: ${value}`);
  if (!Number.isSafeInteger(cents)) throw new Error(`Amount too large: ${value}`);
  return BigInt(cents);
}

export function formatMinor(amount: Minor): string {
  const abs = amount < 0n ? -amount : amount;
  const units = (abs / 100n).toString().replace(/\B(?=(\d{3})+$)/g, ',');
  return `${amount < 0n ? '-' : ''}${units}.${(abs % 100n).toString().padStart(2, '0')}`;
}

export const sum = (amounts: Iterable<Minor>): Minor => {
  let total = 0n;
  for (const amount of amounts) total += amount;
  return total;
};

/** An equal part of an amount, to the nearest cent. */
export function average(total: Minor, parts: number): Minor {
  const n = BigInt(parts);
  const half = total < 0n ? -n : n;
  return (total * 2n + half) / (n * 2n);
}

/** Up to a whole unit: 12.01 becomes 13. */
export const roundUp = (amount: Minor): Minor => ((amount + 99n) / 100n) * 100n;

/** Reads what a person types: "6.5", "1250" or "6,50". Undefined when it is not an amount. */
export function parseMinor(text: string): Minor | undefined {
  const match = /^(\d{1,12})(?:[.,](\d{0,2}))?$/.exec(text.trim());
  if (!match) return undefined;
  return BigInt(match[1]!) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
}
