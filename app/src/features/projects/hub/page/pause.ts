// Pausing a project: until a day it comes back by itself, and for a reason,
// both of which may be left out.

import { create } from "zustand";

import type { NoteMeta } from "../../../../lib/vault/types";
import { changeProjectState } from "../../state/state-actions";

export type PausePage = Pick<NoteMeta, "path" | "title" | "props" | "kind">;

/** As much as the vault keeps of a reason. */
export const MOST_REASON = 200;

/** Pauses the project, or changes its pause; `until` is a day or null. */
export const pauseProject = (page: PausePage, until: string | null, why: string): Promise<boolean> =>
  changeProjectState(page, { status: "Paused", pausedUntil: until, pausedFor: why.replace(/\s+/g, " ").trim().slice(0, MOST_REASON) || null });

/** The project whose pause is being asked about. */
export const usePauseAsk = create<{ page: PausePage | null }>(() => ({ page: null }));
export const askToPause = (page: PausePage): void => usePauseAsk.setState({ page });
