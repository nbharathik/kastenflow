// The places of what goes to the trash in Favourites and among the pins. They
// go with it, and are kept by what the trash calls it, so that Undo and
// Restore, also in a later session, put each back where it was.

import { usePrefs } from "./prefs";
import { projectFolder } from "./tree";
import { keep, kept } from "./vault-window";

/** Which list, what is in it, and how far down it was. */
type Mark = [list: List, name: string, at: number];
type List = "favourites" | "pinnedPages" | "pinnedProjects";

const LISTS: readonly List[] = ["favourites", "pinnedPages", "pinnedProjects"];
/** Trashings remembered: the oldest go first. */
const MOST = 200;

const isMark = (value: unknown): value is Mark =>
  Array.isArray(value) && LISTS.includes(value[0] as List) && typeof value[1] === "string" && typeof value[2] === "number";

function remembered(): [string, Mark[]][] {
  const saved = kept()?.setAside;
  if (!Array.isArray(saved)) return [];
  return saved.flatMap((entry: unknown) =>
    Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1]) ? [[entry[0], entry[1].filter(isMark)] as [string, Mark[]]] : [],
  );
}

/** Whether anything in the trash had a place in one of the lists. */
export const anySetAside = (): boolean => remembered().length > 0;

/** Takes the pages in `going`, and all that is in the project's `folder`, off the lists, and remembers where they were. */
export function setAside(trashed: string, going: readonly string[], folder: string | null): void {
  const prefs = usePrefs.getState();
  const gone = new Set(going);
  const project = folder?.slice("projects/".length, -1);
  const goes = (list: List, name: string) => (list === "pinnedProjects" ? name === project : gone.has(name) || (folder !== null && name.startsWith(folder)));
  const marks: Mark[] = [];
  const left: Partial<Record<List, string[]>> = {};
  for (const list of LISTS) {
    const names = prefs[list];
    names.forEach((name, at) => goes(list, name) && marks.push([list, name, at]));
    if (names.some((name) => goes(list, name))) left[list] = names.filter((name) => !goes(list, name));
  }
  if (marks.length === 0) return;
  prefs.set(left);
  keep({ setAside: [...remembered(), [trashed, marks]].slice(-MOST) });
}

/** Puts back what went with `trashed`, which is at `path` again: in the folder of that name now, for a project. */
export function putMarksBack(trashed: string, path: string): void {
  const all = remembered();
  const marks = all.find(([name]) => name === trashed)?.[1];
  if (!marks) return;
  keep({ setAside: all.filter(([name]) => name !== trashed) });
  // `.trash/<time>/<path>` says where it was.
  const was = trashed.split("/").slice(2).join("/");
  const [old, now] = [projectFolder(was), projectFolder(path)];
  const place = (list: List, name: string) => {
    if (list === "pinnedProjects") return now ? now.slice("projects/".length, -1) : name;
    if (name === was) return path;
    return old && now && name.startsWith(old) ? now + name.slice(old.length) : name;
  };
  const prefs = usePrefs.getState();
  const lists: Partial<Record<List, string[]>> = {};
  // From the top down, so that each stands as far down as it did.
  for (const [list, name, at] of marks) {
    const names = (lists[list] ??= [...prefs[list]]);
    const back = place(list, name);
    if (!names.includes(back)) names.splice(at, 0, back);
  }
  prefs.set(lists);
}
