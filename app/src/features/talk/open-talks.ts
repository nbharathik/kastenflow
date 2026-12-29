// The talks open in the window, so that a command (Present this page) shows what is written now, with the last letters typed, and begins at
// the slide being written.

import type { TalkSpot } from "../pages/editor/talk/api";

/** What a talk is made of: the page's words and what its slides look like. */
export interface TalkSource {
  path: string;
  id: string | null;
  title: string;
  project: string | null;
  /** The page's Markdown. */
  body: string;
  /** Its `slides-theme`. */
  theme: string | undefined;
}

export interface OpenTalk {
  path(): string;
  /** The page as it is now. */
  source(): TalkSource;
  /** The part being written. */
  spot(): TalkSpot;
}

const open = new Set<OpenTalk>();

/** Registers a talk that is shown; returns how to forget it. */
export function registerTalk(talk: OpenTalk): () => void {
  open.add(talk);
  return () => void open.delete(talk);
}

export const openTalk = (path: string): OpenTalk | undefined => [...open].find((talk) => talk.path() === path);
