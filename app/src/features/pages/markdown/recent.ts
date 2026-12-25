// What was made of a piece of text, kept for the next time the same text comes:
// saving a page with columns reads each columns block's source again every
// pause in typing, though most of them did not change.

/** A function of a text whose last `limit` answers are kept. The answer must depend on the text alone. */
export function remembering<V>(limit: number, make: (text: string) => V): (text: string) => V {
  const held = new Map<string, V>();
  return (text) => {
    if (held.has(text)) {
      const value = held.get(text)!;
      // Used last, so it is the one kept longest.
      held.delete(text);
      held.set(text, value);
      return value;
    }
    const value = make(text);
    held.set(text, value);
    if (held.size > limit) held.delete(held.keys().next().value as string);
    return value;
  };
}
