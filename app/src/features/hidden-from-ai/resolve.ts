// Which choice decides whether AI sees something: its own, then the pages it
// is inside, then the folders from the innermost out, where a project's page
// decides for its folder (kasten-core's `veil`). Pure: the browser preview's
// vault uses it to say what is hidden, and the window to say why.

export interface PageAt {
  path: string;
  id: string | null;
  parent: string | null;
}

export type Choices = Readonly<Record<string, boolean>>;

/** The vault's pages, as far as they are needed here. */
export interface Pages {
  at(path: string): PageAt | undefined;
  byId(id: string): PageAt | undefined;
}

/** What decides for something that makes no choice of its own. */
export interface Decided {
  hidden: boolean;
  by: "page" | "project" | "folder" | "vault";
  path: string;
}

const NOTE = /\.(md|markdown)$/i;
const PROJECT = "/_project.md";

export const isNote = (path: string): boolean => NOTE.test(path);

/** One spelling for all, and a page without its ending. */
const keyOf = (path: string): string => path.trim().replace(/\\/g, "/").toLowerCase().replace(/^\.\//, "").replace(/^\/+|\/+$/g, "").replace(NOTE, "");

/** A project's folder has its choice in the project's page; anything else is itself. */
export function holderOf(path: string, pages: Pages): string {
  return !isNote(path) && pages.at(path + PROJECT) ? path + PROJECT : path;
}

/** The choices that hold for a folder or a single file, by `keyOf` their path. */
export function placesOf(choices: Choices): Map<string, Decided> {
  const places = new Map<string, Decided>();
  const entries = Object.entries(choices);
  for (const [path, hidden] of entries) if (!isNote(path)) places.set(keyOf(path), { hidden, by: keyOf(path) === "" ? "vault" : "folder", path });
  // A project's page has the last word on its folder.
  for (const [path, hidden] of entries) if (path.endsWith(PROJECT)) places.set(keyOf(path.slice(0, -PROJECT.length)), { hidden, by: "project", path });
  return places;
}

/** The innermost folder with a choice, from `key` out. */
function byPlace(places: ReadonlyMap<string, Decided>, key: string): Decided | null {
  for (let at = key; at !== ""; at = at.slice(0, Math.max(at.lastIndexOf("/"), 0))) {
    const found = places.get(at);
    if (found) return found;
  }
  return places.get("") ?? null;
}

/** What decides for `path` when its own choice is left out; null when nothing does. */
export function inherited(path: string, choices: Choices, places: ReadonlyMap<string, Decided>, pages: Pages): Decided | null {
  const holder = holderOf(path, pages);
  let page = pages.at(holder);
  // A ring of parents, made by hand, ends too.
  for (let i = 0; i < 64 && page?.parent; i++) {
    page = pages.byId(page.parent);
    if (!page || page.path === holder) break;
    const hidden = choices[page.path];
    if (hidden !== undefined) return { hidden, by: page.path.endsWith(PROJECT) ? "project" : "page", path: page.path };
  }
  const outOf = (key: string) => key.slice(0, Math.max(key.lastIndexOf("/"), 0));
  // A project's own folder says what its page says, so it does not count here.
  if (holder.endsWith(PROJECT)) return byPlace(places, outOf(outOf(keyOf(holder))));
  // A page goes with the folder of its own name beside it; a file or a folder starts from what it is in.
  return byPlace(places, isNote(holder) ? keyOf(holder) : outOf(keyOf(holder)));
}

/** Whether `path` is hidden, everything weighed. */
export function isHidden(path: string, choices: Choices, places: ReadonlyMap<string, Decided>, pages: Pages): boolean {
  return choices[holderOf(path, pages)] ?? inherited(path, choices, places, pages)?.hidden ?? false;
}

/** Whether a folder is hidden, by the folders alone. */
export const folderHidden = (path: string, places: ReadonlyMap<string, Decided>): boolean => byPlace(places, keyOf(path))?.hidden ?? false;
