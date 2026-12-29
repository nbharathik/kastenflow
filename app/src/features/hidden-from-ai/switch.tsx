// The switch "Hide from AI", as a menu row and a command: what it says for
// something that is shown, hidden by its own choice or hidden by what it is
// in, and what it writes. A choice is only kept while it says something else
// than what the thing is in: showing a page again leaves no needless "false".

import type { MenuItem } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import { useWorkspace } from "../workspace/store";
import type { Say } from "../workspace/undo";
import { folderHidden, holderOf, inherited, isNote, type Decided, type Pages } from "./resolve";
import { loadHidden, pagesOf, useHiddenStore, watchHidden } from "./store";

const BY: Record<Decided["by"], string> = {
  page: "Hidden by the page it is in",
  project: "Hidden by its project",
  folder: "Hidden by its folder",
  vault: "Hidden with the whole vault",
};

export interface Switch {
  label: "Hide from AI" | "Show to AI" | "Show to AI anyway";
  /** Why it is hidden, when that is not its own choice alone. */
  hint?: string;
  /** What a click writes: null leaves it to what it is in. */
  choice: boolean | null;
}

interface Standing {
  hidden: boolean;
  own: boolean | null;
  above: Decided | null;
}

const pages = (): Pages => pagesOf(useWorkspace.getState().notes);

/** How `path` (a page, a file or a folder) stands now. */
function standing(path: string): Standing {
  const { choices, places, paths } = useHiddenStore.getState();
  const all = pages();
  const holder = holderOf(path, all);
  // The vault says what is hidden; only a folder is not in its list.
  const listed = isNote(holder) || /\.(canvas|deck|drawio)$/i.test(holder);
  return { hidden: listed ? paths.has(holder) : folderHidden(path, places), own: choices[holder] ?? null, above: inherited(path, choices, places, all) };
}

/** What the switch offers for `path`. */
export function switchFor(path: string): Switch {
  const { hidden, own, above } = standing(path);
  // Shown in a hidden place by its own choice: without that choice it is hidden again.
  if (!hidden) return { label: "Hide from AI", choice: own === false && above?.hidden ? null : true };
  if (own && !above?.hidden) return { label: "Show to AI", choice: null };
  return { label: "Show to AI anyway", hint: above?.hidden ? BY[above.by] : "Hidden by what it is in", choice: false };
}

/** How many things inside `path` people chose to show all the same. */
function shownInside(path: string): number {
  const { choices, places } = useHiddenStore.getState();
  const all = pages();
  const holder = holderOf(path, all);
  return Object.keys(choices).filter((at) => choices[at] === false && inherited(at, choices, places, all)?.path === holder).length;
}

function words(path: string, name: string, choice: boolean | null): string {
  // Its own choice is the nearest one, so only without one does the rest decide.
  if (!(choice ?? standing(path).hidden)) return `AI can see “${name}” again`;
  const shown = shownInside(path);
  const still = shown === 0 ? "" : shown === 1 ? ". 1 thing in it has its own choice and stays shown" : `. ${shown} things in it have their own choice and stay shown`;
  return `Hidden from AI: “${name}”${still}`;
}

/** Writes the choice for `path`, and says so with an Undo; false when it could not. */
export async function setHidden(path: string, name: string, choice: boolean | null, say: Say = useWorkspace.getState().toast): Promise<boolean> {
  const { client, noteChanged } = useWorkspace.getState();
  if (!client) return false;
  const holder = holderOf(path, pages());
  const own = () => useHiddenStore.getState().choices[holder] ?? null;
  const before = own();
  try {
    const note = await client.setHiddenFromAi(holder, choice);
    if (note) noteChanged(note.meta);
  } catch (err) {
    say(err instanceof Error ? err.message : String(err), "failed");
    return false;
  }
  await loadHidden();
  say(words(path, name, choice), { label: "Undo", run: (say) => setHidden(path, name, before, say), fits: () => own() === choice });
  return true;
}

/** The menu row for `path`, which is called `name`. */
export function hiddenItem(path: string, name: string): MenuItem {
  watchHidden();
  const { label, hint, choice } = switchFor(path);
  return { label, hint, icon: <Icon name={label === "Hide from AI" ? "eye-off" : "eye"} className="size-4" />, onSelect: () => void setHidden(path, name, choice) };
}
