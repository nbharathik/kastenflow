// Whether a page is a talk, and whether its slides show beside it. Small on purpose: the page's row, its menu and the palette read this,
// and what draws and makes the slides loads only for a talk that is open.

import { create } from "zustand";

import type { NoteMeta } from "../../lib/vault/types";
import { pageFor } from "../workspace/page/open-page";
import { setLayout, usePageLayouts } from "../workspace/page/page-layout";
import { usePrefs } from "../workspace/prefs";
import { useWorkspace } from "../workspace/store";

/** What a talk that is open tells the page's row, by pane. */
interface PaneState {
  /** Too narrow for the page and its slides beside each other: they lie over it when asked for. */
  narrow: boolean;
  /** They do now. */
  over: boolean;
}

export const useTalkPanes = create<{ of: Readonly<Record<string, PaneState>> }>()(() => ({ of: {} }));

export function setTalkPane(pane: string, state: PaneState | null): void {
  const { [pane]: was, ...rest } = useTalkPanes.getState().of;
  if (state ? was?.narrow === state.narrow && was.over === state.over : !was) return;
  useTalkPanes.setState({ of: state ? { ...rest, [pane]: state } : rest });
}

/** Whether `path`'s page is a talk (`layout: talk`), kept up to date for the row and the menu. */
export function useTalk(path: string): boolean {
  const session = pageFor(path);
  return usePageLayouts((s) => (session ? s.of.get(session)?.layout === "talk" : false));
}

export function isTalk(path: string): boolean {
  const session = pageFor(path);
  return session !== undefined && usePageLayouts.getState().of.get(session)?.layout === "talk";
}

/** A page or a card can be a talk; a day, a project's page and a chat are something else. */
export const canBeTalk = (note: NoteMeta): boolean => note.kind === "page" || note.kind === "card";

/** Writes `note` as a talk, or shows it as a plain page again: its `layout` key, which nothing else in the file depends on. */
export function toggleTalk(note: NoteMeta): void {
  const session = pageFor(note.path);
  if (!session) return;
  const on = isTalk(note.path);
  setLayout(session, "layout", on ? null : "talk");
  if (!on) usePrefs.getState().set({ talkSlides: true });
}

/** Whether the slides show in `pane` now. */
export function useSlidesShown(pane: string): boolean {
  const beside = usePrefs((s) => s.talkSlides);
  const state = useTalkPanes((s) => s.of[pane]);
  return state?.narrow ? state.over : beside;
}

/** Page only, or page and slides. In a narrow pane they come over the page for as long as they are wanted; beside it, the choice is kept. */
export function toggleSlides(pane: string): void {
  const state = useTalkPanes.getState().of[pane];
  if (state?.narrow) setTalkPane(pane, { narrow: true, over: !state.over });
  else usePrefs.getState().set({ talkSlides: !usePrefs.getState().talkSlides });
}

/** Starts a page to write a talk in, in the project in front. */
export function writeTalk(): Promise<void> {
  return import("./new-talk").then((m) => m.newTalk()).catch((err: unknown) => useWorkspace.getState().toast(`Could not start the talk: ${err instanceof Error ? err.message : String(err)}`, "failed"));
}

/** Presents the talk `note` from the slide being written, or from the start. */
export function presentTalkPage(note: NoteMeta, from: "start" | "current" = "current"): void {
  void import("./make").then((m) => m.presentTalk(note, from)).catch((err: unknown) => useWorkspace.getState().toast(`Presenting failed: ${err instanceof Error ? err.message : String(err)}`, "failed"));
}
