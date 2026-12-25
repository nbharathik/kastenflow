// Which project's overview is in the side peek. By itself, since the window
// asks from its start while the overview loads when it is opened.

import { create } from "zustand";

/** The project page whose overview is in the side peek, by its path. */
export const useProjectSide = create<{ path: string | null; close(): void }>()((set) => ({
  path: null,
  close: () => set({ path: null }),
}));
