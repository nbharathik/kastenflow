// Insert → Slides from another deck…: the editor asks here, and the finder over its deck answers.

import { create } from "zustand";

interface InsertSlides {
  /** The deck the slides go into, and the slide they go after. */
  into: { path: string; after: string } | null;
  ask(into: { path: string; after: string }): void;
  close(): void;
}

export const useInsertSlides = create<InsertSlides>((set) => ({
  into: null,
  ask: (into) => set({ into }),
  close: () => set({ into: null }),
}));
