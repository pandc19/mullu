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
