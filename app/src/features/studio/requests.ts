// Asking for the "New Studio" dialog, from the sidebar or the box of Ctrl+K.
// The sidebar's tree draws it, which is there also while the sidebar is hidden.

import { create } from "zustand";

export const useNewStudio = create<{ asked: boolean }>()(() => ({ asked: false }));

export const askNewStudio = (asked: boolean): void => useNewStudio.setState({ asked });
