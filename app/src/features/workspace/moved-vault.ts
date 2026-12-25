// A vault whose folder was moved or renamed keeps what this window has for
// it: its tabs, side stack, favourites, pins and tab sets, how its reviews and
// lists were set up, a note or comment not sent yet, and typing that
// could not be saved. All of that is kept under the folder, so the window
// remembers which folder each vault was in last, by the vault's name on this
// computer (the core gives it, and gives a copy of a vault another one).

import { carryDrafts } from "../../lib/use-draft";
import { readSaved } from "./saved";
import { carryUnsaved } from "./page/unsaved";
import { windowKey } from "./vault-window";

const KEY = "kasten.vault-folders";

const folders = (): Record<string, string> =>
  Object.fromEntries(Object.entries(readSaved(KEY) ?? {}).filter((e): e is [string, string] => typeof e[1] === "string"));

/** What the reviews, the Projects page and Home keep: one record each, with a part in it for every vault by its folder. */
const BY_FOLDER = ["kasten.reviews", "kasten.projects-hub", "kasten.home-earlier"];

function carryParts(from: string, to: string): void {
  for (const key of BY_FOLDER) {
    const all = readSaved(key);
    if (all?.[from] !== undefined) localStorage.setItem(key, JSON.stringify({ ...all, [to]: all[from] }));
  }
}

/** What is kept under `from` is kept under `to` as well, in place of an older record there. Words that were not saved are shown to the person in
 * one vault only, so they leave `from` unless another vault is there that may be theirs (`stays`). */
function carry(from: string, to: string, stays: boolean): void {
  const had = localStorage.getItem(windowKey(from));
  if (had !== null) localStorage.setItem(windowKey(to), had);
  carryParts(from, to);
  carryUnsaved(from, to, stays);
  carryDrafts(from, to);
}

/** Where the things of a vault wait whose folder another vault has now. No folder is called so. */
const waiting = (id: string) => `vault:${id}`;

/** Says that the vault `id` is open in `folder`. Called before anything reads what is kept for it. */
export function followVault(id: string | null, folder: string): void {
  if (!id) return;
  try {
    const known = folders();
    const before = known[id];
    if (before === folder) return;
    // Another vault was here: its things wait for it, as this one goes on writing where they are.
    for (const [other, place] of Object.entries(known)) {
      if (other === id || place !== folder) continue;
      carry(folder, waiting(other), true);
      known[other] = waiting(other);
    }
    if (before !== undefined) carry(before, folder, false);
    localStorage.setItem(KEY, JSON.stringify({ ...known, [id]: folder }));
  } catch {
    // Storage is full or off: the vault opens with what is under its folder, and what was kept stays where it is.
  }
}
