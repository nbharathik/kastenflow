// Text fields whose every letter goes into the widget's lines at once.

import { useState } from "react";

import { amountOf } from "../../model/values";

/** The number a person typed (`1,250.50`), or null when it is none. */
export const numberIn = (text: string): number | null => amountOf(text)?.value ?? null;

/** What a field shows: what stands in the widget, but for the spaces of someone still typing. */
export function useTyped(value: string, write: (text: string) => void): { text: string; type(text: string): void; leave(): void } {
  const [typed, setTyped] = useState<string | null>(null);
  return {
    text: typed !== null && typed.trim() === value.trim() ? typed : value,
    type: (text) => {
      setTyped(text);
      if (text.trim() !== value.trim()) write(text.trim());
    },
    leave: () => setTyped(null),
  };
}
