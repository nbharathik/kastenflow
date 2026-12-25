// What the page menu and the palette do with a page's sections: present it,
// draw it as cards, make a deck of it. Each acts on a page that is open.

import type { NoteMeta } from "../../../lib/vault/types";
import { pageFor } from "../../workspace/page/open-page";
import { layoutBeforeSmart, noteLayoutBeforeSmart, setLayout, usePageLayouts } from "../../workspace/page/page-layout";
import { useWorkspace } from "../../workspace/store";
import { isTalk, presentTalkPage } from "../../talk/state";
import { currentProject } from "../../projects/overview/open";
import { presentPage } from "../editor/sections/registry";
import { useStoryboard } from "./storyboard/state";
import { setSmartSide, type SmartSide } from "../../smart/use-smart-side";

/** What the editor knows a page by: its note id, or its path while it is a draft. */
export const pageKeyOf = (note: NoteMeta): string => note.id || note.path;

/** Presents `note` from its first slide; says how to make slides when there is nothing to show. */
export function presentThisPage(note: NoteMeta): void {
  // A smart page is shown as it is, full screen; there are no sections to step through.
  const session = pageFor(note.path);
  if (session && usePageLayouts.getState().of.get(session)?.layout === "smart") {
    void import("../../smart/author/flows").then((m) => m.togglePresentSmart());
    return;
  }
  if (isTalk(note.path)) return presentTalkPage(note);
  if (presentPage(pageKeyOf(note)) === 0) useWorkspace.getState().toast("Nothing to present yet. Each section is a slide: a line of --- starts the next one.");
}

/** Whether `path`'s page draws its sections as cards, kept up to date for the menu. */
export function useSmartLayout(path: string): boolean {
  const session = pageFor(path);
  return usePageLayouts((s) => (session ? s.of.get(session)?.layout === "sections" : false));
}

/** The code of the language `path`'s page says it is in: null when it says none, undefined while the page is not open. */
export function usePageLanguage(path: string): string | null | undefined {
  return usePageLayouts((s) => {
    const session = pageFor(path);
    const own = session && s.of.get(session);
    return own ? (own.language ?? null) : undefined;
  });
}

/** Draws the sections of `note` as cards, or as the plain page: its `layout` key, which nothing else in the file depends on. */
export function toggleSmartLayout(note: NoteMeta): void {
  const session = pageFor(note.path);
  if (!session) return;
  const on = usePageLayouts.getState().of.get(session)?.layout === "sections";
  setLayout(session, "layout", on ? null : "sections");
}

/** Whether the open page `note` is a smart page (`layout: smart`), as it stands now. */
export function isSmartPage(note: NoteMeta): boolean {
  const session = pageFor(note.path);
  return session !== undefined && usePageLayouts.getState().of.get(session)?.layout === "smart";
}

/** Whether `path`'s page is a smart page (`layout: smart`), kept up to date for the menu. */
export function useSmartPage(path: string): boolean {
  const session = pageFor(path);
  return usePageLayouts((s) => (session ? s.of.get(session)?.layout === "smart" : false));
}

/** Makes `note` a smart page or an ordinary one again: its `layout` key, which nothing else in the file depends on. One that was drawn as sections or a talk before is so again. A page with no view of its own yet says so, with its notes one click away. */
export function toggleSmartPage(note: NoteMeta): void {
  const session = pageFor(note.path);
  if (!session) return;
  if (isSmartPage(note)) setLayout(session, "layout", layoutBeforeSmart(session));
  else {
    noteLayoutBeforeSmart(session);
    setLayout(session, "layout", "smart");
  }
  setSmartSide(pageKeyOf(note), "smart");
}

/** Switches a smart page between its smart view, its notes and the history of its code. */
export function showSmartSide(note: NoteMeta, side: SmartSide): void {
  const session = pageFor(note.path);
  if (session && usePageLayouts.getState().of.get(session)?.layout === "smart") setSmartSide(pageKeyOf(note), side);
}

/** Asks which pages of the project the person is in to make a talk from. */
export function talkFromProject(): void {
  const { place, notes } = useWorkspace.getState();
  const project = currentProject(place, notes);
  if (project) useStoryboard.getState().choose(project);
}

/** Makes a deck of the sections of `note` (loaded when first asked, with the slide engine). */
export function sectionsToDeck(note: NoteMeta): void {
  void import("./to-deck").then((m) => m.turnSectionsIntoDeck(note));
}
