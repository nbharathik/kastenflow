// The slides picked in a finder. They stay picked while the person looks for others, so slides from several decks can go into one.

import { create } from "zustand";

import type { SlideRef } from "./slide-ref";

/** The finder on a page, and the one an editor opens to insert slides: each has its own. */
export type TrayOf = "page" | "insert";

export const useTray = create<Record<TrayOf, SlideRef[]>>(() => ({ page: [], insert: [] }));

export const setTray = (of: TrayOf, refs: SlideRef[]): void => useTray.setState({ [of]: refs });
