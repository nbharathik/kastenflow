// The chats kept at the top of the list. A choice of this window, in the
// browser's storage like the panel's: a pinned chat is in the list also when
// the list's size has moved it to Archived.

import { create } from "zustand";

const KEY = "kasten.chat.pins";

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

interface Pins {
  /** Pinned last first. */
  ids: readonly string[];
  pin(id: string, on: boolean): void;
}

export const usePins = create<Pins>()((set, get) => ({
  ids: read(),
  pin(id, on) {
    const others = get().ids.filter((one) => one !== id);
    const ids = on ? [id, ...others] : others;
    set({ ids });
    try {
      localStorage.setItem(KEY, JSON.stringify(ids));
    } catch {
      // The pins then last until the window closes.
    }
  },
}));
