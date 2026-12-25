// Whether the storyboard dialog is open, and for which page; or the choice of a project's pages that comes before it. Tiny on purpose: the shell reads it at start-up, and the dialog (with the slide
// engine it uses) is loaded when it is first shown.

import type { StoryEntry } from "@kasten-slides/wasm";
import { create } from "zustand";

import type { NoteMeta } from "../../../../lib/vault/types";
import type { History } from "./history";
import type { Row } from "./model";

/** A storyboard as it was left. */
export interface LeftBoard {
  history: History<Row[]>;
  title: string;
  project: string;
  template: string;
  shape: string;
}

/** What the dialog is asked to storyboard: a page, and the slides drafted from it; or a project, and the slides of its pages. */
export interface StoryboardRequest {
  note: NoteMeta;
  entries: StoryEntry[];
  /** The slides are of several pages. */
  pages?: boolean;
  /** The storyboard as it was when it was closed, to go on with. */
  left?: LeftBoard;
}

interface StoryboardState {
  request: StoryboardRequest | null;
  /** The project whose pages are being chosen. */
  choosing: NoteMeta | null;
  /** Asks which pages of a project to make a talk from. */
  choose(project: NoteMeta): void;
  show(request: StoryboardRequest): void;
  hide(): void;
}

export const useStoryboard = create<StoryboardState>((set) => ({
  request: null,
  choosing: null,
  choose: (choosing) => set({ choosing, request: null }),
  show: (request) => set({ request, choosing: null }),
  hide: () => set({ request: null, choosing: null }),
}));
