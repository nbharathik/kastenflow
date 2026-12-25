// Whether "Your maths commands" is open. By itself, so that the window can ask without the reader of formulas.

import { create } from "zustand";

export const useMathsDialog = create<{ open: boolean }>()(() => ({ open: false }));
export const openMathsDialog = (): void => useMathsDialog.setState({ open: true });
