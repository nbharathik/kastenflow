// What stands on a tab, and wherever a place is named by its tab: an icon and a title.

import { boardTitle, useBoards } from "../features/boards/store";
import { useWebTitles, webTitle } from "../features/browser/titles";
import { deckTitle, useDecks } from "../features/slides/store";
import { sourceTitle, useSources } from "../features/sources/store";
import { draftSpec, isDraft } from "../features/workspace/drafts";
import { reviewName } from "../features/review-screens/place";
import { iconOf, titleOf } from "../features/workspace/names";
import { useWorkspace } from "../features/workspace/store";
import type { Place } from "../features/workspace/tabs";
import { noteAt } from "../features/workspace/tree";
import { whereIfShared } from "../features/workspace/where";
import { withoutPageEnding } from "../lib/vault/note-name";
import type { BoardInfo, DeckInfo, NoteMeta, SourceInfo } from "../lib/vault/types";
import { CATALOG } from "../plugins/catalog";
import { viewById } from "../plugins/contributions";
import { lineIcon } from "../ui/glyph";
import { findNav } from "./nav";

export interface TabFace {
  icon: string;
  title: string;
  /** Where it lives, when the title alone does not tell it from another. */
  where?: string;
}

/** A tab's face: the note's icon and title, a board's or a PDF's title, or
 * the view's name, with the sidebar's line icon for it (ui/glyph.ts). */
export function tabFace(place: Place, notes: NoteMeta[], boards: readonly BoardInfo[] = [], sources: readonly SourceInfo[] = [], decks: readonly DeckInfo[] = []): TabFace {
  // A browser tab is named by its page, as the page said, else its site.
  if (place.view === "web") return { icon: lineIcon("globe"), title: webTitle(place.url), ...(place.url ? { where: place.url } : {}) };
  if (place.view === "search") return { icon: lineIcon("search"), title: place.query?.trim() || "Search" };
  if (place.view === "slides" && place.path) return { icon: lineIcon("present"), title: deckTitle(decks, place.path) };
  // A plugin's view may name a tab by the file it shows.
  const face = place.view.startsWith("plugin:") ? viewById(place.view)?.face?.(place) : null;
  if (face) return { icon: lineIcon(face.icon), title: face.title };
  if (place.view === "boards" && place.path) return { icon: lineIcon("board"), title: boardTitle(boards, place.path) };
  if (place.view === "highlights" && place.path) {
    return { icon: lineIcon("book"), title: sourceTitle(sources, place.path) };
  }
  if (place.view === "tags" && place.path) return { icon: lineIcon("tag"), title: place.path };
  if (place.view === "page") {
    if (isDraft(place.path)) return draftSpec(place.path)?.kind === "card" ? { icon: lineIcon("card"), title: "Quick note" } : { icon: lineIcon("page"), title: "New page" };
    const note = place.path ? noteAt(notes, place.path) : undefined;
    if (!note) return { icon: lineIcon("page"), title: withoutPageEnding(place.path?.split("/").pop() ?? "") || "Page" };
    // Pages that share a title say where they live, on hover.
    const where = whereIfShared(note, notes);
    return { icon: iconOf(note), title: titleOf(note), ...(where ? { where } : {}) };
  }
  if (place.view === "home") return { icon: lineIcon("home"), title: "Home" };
  if (place.view === "tasks") return { icon: lineIcon("tasks"), title: "Tasks" };
  // A project's overview and a graph around a page name what they are of.
  if (place.view === "overview") {
    const project = place.path ? noteAt(notes, place.path) : undefined;
    // Its page and its other views are one project: the tab stays as it is from one to the next.
    return project ? { icon: iconOf(project), title: titleOf(project) } : { icon: lineIcon("dashboard"), title: "Project overview" };
  }
  if (place.view === "graph" && place.path) {
    const page = noteAt(notes, place.path);
    return { icon: lineIcon("graph"), title: page ? `Graph · ${titleOf(page)}` : "Graph" };
  }
  if (place.view === "reviews") return { icon: lineIcon("calendar-check"), title: place.path ? reviewName(place.path, notes) : "Reviews" };
  const nav = findNav(place.view);
  // A plugin that is off, or not loaded yet, still has its name.
  const plugin = nav ? undefined : CATALOG.find((entry) => `plugin:${entry.manifest.id}` === place.view)?.manifest;
  if (plugin) return { icon: lineIcon(plugin.icon), title: plugin.name };
  return { icon: lineIcon(nav?.icon ?? "page"), title: nav?.label ?? place.view };
}

const NO_SOURCES: SourceInfo[] = [];

/** The face of any place as things are named now. */
export function useTabFace(): (place: Place) => TabFace {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const sources = useSources((s) => s.list) ?? NO_SOURCES;
  // Browser tabs are named by their pages' titles, which arrive as pages load.
  useWebTitles((s) => s.titles);
  return (place) => tabFace(place, notes, boards, sources, decks);
}
