// Whether a page's properties show under its title or fold into one line.
// Each page remembers its own choice by note id (a window preference, so
// folding never writes the file); without one, Settings → Pages decides.

import type { NoteMeta } from "../../../lib/vault/types";
import { useTags } from "../../tags/store";
import { isDraft } from "../drafts";
import { usePrefs, type PropsFold } from "../prefs";
import { useWorkspace } from "../store";

/** More properties than this fold by default, with "Folded when more than 3": the top of a page stays a line or a few. */
export const FOLD_ABOVE = 3;

/** The key a page's choice is kept under: its id, which renames do not change. */
export const foldKey = (note: Pick<NoteMeta, "id" | "path">): string => note.id || note.path;

/**
 * Properties Kasten keeps for a page's own views: a project's home sections and its saved overview tables.
 * They are changed in those views (Customize, the overview's tables), so the property list does not offer
 * them as text and does not count them; they stay in the file as they are.
 */
export const VIEW_KEYS: ReadonlySet<string> = new Set(["home", "overview", "panel_sections", "pinned_pages"]);

/** How many properties a note has a value for. */
export const propertyCount = (note: Pick<NoteMeta, "props">): number => Object.keys(note.props).filter((key) => !VIEW_KEYS.has(key)).length;

/** Whether a note has any: its own, or one that a tag of it brings, which may still be empty. */
export function hasProperties(note: Pick<NoteMeta, "props" | "tags">): boolean {
  if (propertyCount(note) > 0) return true;
  const brings = (tag: string) => useTags.getState().schemas?.some((schema) => schema.name.toLowerCase() === tag.toLowerCase() && schema.properties.length > 0) ?? false;
  return note.tags.some(brings);
}

/** Whether the block is folded: the page's own choice, else the default for `count` properties. */
export function isFolded(mode: PropsFold, choice: boolean | undefined, count: number): boolean {
  if (choice !== undefined) return choice;
  return mode === "folded" || (mode === "auto" && count > FOLD_ABOVE);
}

/** Remembers that `note`'s properties are folded or shown, by hand. */
export function setFoldChoice(note: Pick<NoteMeta, "id" | "path">, folded: boolean): void {
  const { propsFolded, set } = usePrefs.getState();
  const key = foldKey(note);
  if (propsFolded[key] !== folded) set({ propsFolded: { ...propsFolded, [key]: folded } });
}

/** Folds (true) or unfolds (false) the properties of `note`; says so when it has none. */
export function foldProperties(note: NoteMeta, folded: boolean): void {
  if (!hasProperties(note)) {
    useWorkspace.getState().toast("This page has no properties yet. Add in its menu starts one.");
    return;
  }
  setFoldChoice(note, folded);
}

/** Flips the folded state of `note`'s properties. */
export function toggleFold(note: NoteMeta): void {
  const { propsFold, propsFolded } = usePrefs.getState();
  foldProperties(note, !isFolded(propsFold, propsFolded[foldKey(note)], propertyCount(note)));
}

/** The key action for Ctrl+Alt+P: flips the page in front. */
export function toggleFoldOfOpenPage(): void {
  const { place, notes } = useWorkspace.getState();
  const note = place.view === "page" && place.path ? notes.find((n) => n.path === place.path) : undefined;
  if (note) toggleFold(note);
  else useWorkspace.getState().toast(isDraft(place.path) ? "Write something on this page first" : "Open a page first");
}

/** Folds the properties of every page: forgets each page's own choice and makes folded the default. */
export function foldEveryPage(): void {
  usePrefs.getState().set({ propsFold: "folded", propsFolded: {} });
  useWorkspace.getState().toast("Properties are folded on every page. Settings → Pages changes this.");
}
