// Whether the dialog with the person's maths commands is open. The window's frame listens to it, so nothing that reads maths is in here.

import { create } from "zustand";

export const useMathsDialog = create<{ open: boolean }>()(() => ({ open: false }));
export const openMathsDialog = (): void => useMathsDialog.setState({ open: true });
