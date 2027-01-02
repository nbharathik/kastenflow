// Home as a page of the person's own: an ordinary page with `home: true` in
// its properties, which stands wherever the app goes Home. While there is none
// there is the usual Home (features/home/Home.tsx). Which page that is, and
// the layout with that page in the place of Home; what makes, changes and ends
// it is in features/home/own-home.ts. Pure.

import type { NoteMeta } from "../../lib/vault/types";
import { mapPlaces } from "./history";
import { HOME, samePlace, type Layout, type Place } from "./layout";

/** Whether a page says that it is Home. On a project's page the same word holds what its own home shows. */
export const saysHome = ({ kind, props }: Pick<NoteMeta, "kind"> & Partial<Pick<NoteMeta, "props">>): boolean => kind === "page" && props?.home === true;

const known = new WeakMap<readonly NoteMeta[], NoteMeta | null>();

/** The page that is Home; null while it is the usual one. Two computers can each make one between two syncs: the one made first is it, on both. */
export function homePage(notes: readonly NoteMeta[]): NoteMeta | null {
  const had = known.get(notes);
  if (had !== undefined) return had;
  let found: NoteMeta | null = null;
  for (const note of notes) if (saysHome(note) && (found === null || order(note) < order(found))) found = note;
  known.set(notes, found);
  return found;
}

/** By when a page was made; a file and a copy of it made outside the app ("home 2.md") say the same time, and there the shorter name comes first. The same on every computer. */
const order = ({ created, path }: NoteMeta): string => [created ?? "", String(path.length).padStart(4, "0"), path].join(" ");

/** Whether `path` is the page that is Home. */
export const isHomePath = (notes: readonly NoteMeta[], path: string | undefined): boolean => path !== undefined && homePage(notes)?.path === path;

/** Whether `place` is Home, the usual one or the person's own page. */
export const isHomePlace = (notes: readonly NoteMeta[], { view, path }: Place): boolean => view === "home" || (view === "page" && isHomePath(notes, path));

/** Where `place` is: the person's own page where it says Home. */
export function atHome(notes: readonly NoteMeta[], place: Place): Place {
  const page = place.view === "home" ? homePage(notes) : null;
  return page ? { view: "page", path: page.path } : place;
}

/** `layout` with Home in every tab and step that shows the page at `path`, which is Home no longer. */
export const withUsualHome = (layout: Layout, path: string): Layout => mapPlaces(layout, (place) => (place.view === "page" && place.path === path ? { ...place, view: "home" as const, path: undefined } : place));

/** `layout` with the person's own page in every tab and step that says Home. A pane that shows that page already needs no second tab of it. */
export function withOwnHome(layout: Layout, notes: readonly NoteMeta[]): Layout {
  const home = atHome(notes, HOME);
  if (home.view === "home") return layout;
  const says = new Set<string>();
  const next = mapPlaces(layout, (place) => (place.view === "home" ? { ...place, ...home } : place), (tab) => says.add(tab.id));
  if (next === layout) return layout;
  return {
    ...next,
    panes: next.panes.map((pane) => {
      const there = pane.tabs.find((tab) => !says.has(tab.id) && samePlace(tab.place, home));
      if (!there) return pane;
      const gone = new Set(pane.tabs.filter((tab) => says.has(tab.id) && samePlace(tab.place, home)).map((tab) => tab.id));
      return { ...pane, tabs: pane.tabs.filter((tab) => !gone.has(tab.id)), active: gone.has(pane.active) ? there.id : pane.active };
    }),
  };
}
