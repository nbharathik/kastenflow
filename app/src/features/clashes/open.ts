// Whether "Changed on two computers" is on screen, and which page it is about.
// This is all that the rest of the window loads for it; the dialog itself
// (ClashDialog.tsx) loads when it is first asked for.

import { create } from "zustand";

interface ClashView {
  open: boolean;
  /** The copy it was asked for; null for the first there is. */
  copy: string | null;
}

export const useClashView = create<ClashView>()(() => ({ open: false, copy: null }));

/** Opens the choice between two computers' versions of a page: of the page that `copy` is a second version of, or of the first there is. */
export function openClash(copy?: string): void {
  useClashView.setState({ open: true, copy: copy ?? null });
}

export const closeClash = (): void => useClashView.setState({ open: false, copy: null });
