/** Small choices kept on this device. The native app will need its own version. */
const store = () => (typeof localStorage === 'undefined' ? undefined : localStorage);

export const remember = (key: string, value: string | null) => {
  try {
    if (value === null) store()?.removeItem(key);
    else store()?.setItem(key, value);
  } catch {
    // Private browsing can refuse. The choice then lasts until the page closes.
  }
};
export const recall = (key: string): string | null => {
  try {
    return store()?.getItem(key) ?? null;
  } catch {
    return null;
  }
};
