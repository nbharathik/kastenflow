// Favourites, pins, the order of the projects and the tab sets on each of the
// person's computers: what is changed here goes into the vault a moment later,
// and what another computer changed comes from there. The window's own record
// (`vault-window.ts`) keeps what both had last, so a change made while the
// vault could not be written, or just before the app closed, is not lost.

import type { DeskLists } from "../../lib/vault/desk-types";
import type { VaultClient } from "../../lib/vault/types";
import { inOwnWindow } from "./own-window";
import { usePrefs } from "./prefs";
import type { Saved } from "./saved";
import { keep, kept, readLists, type VaultLists } from "./vault-window";

export const DESK_FILE = ".kasten/desk.json";
/** Clicks are gathered this long before they are written. */
const GATHER_MS = 800;

type Shared = Omit<VaultLists, "homeProject">;
const SHARED: readonly (keyof Shared)[] = ["favourites", "projectOrder", "pinnedProjects", "pinnedPages", "tabSets"];

const sharedOf = (lists: VaultLists): Shared & DeskLists => Object.fromEntries(SHARED.map((key) => [key, lists[key]])) as Shared & DeskLists;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

let client: VaultClient | null = null;
let tell: (text: string) => unknown = () => {};
let told = false;
let timer: ReturnType<typeof setTimeout> | undefined;
let running: Promise<void> | null = null;
let again = false;

/** The lists both this window and the vault had last. */
function was(): DeskLists {
  const saved = kept()?.desk;
  return saved && typeof saved === "object" && !Array.isArray(saved) ? (saved as DeskLists) : {};
}

async function joinOnce(): Promise<void> {
  const of = client;
  if (!of) return;
  const now = sharedOf(usePrefs.getState());
  let joined: DeskLists | null;
  try {
    joined = await of.joinDesk(was(), now);
  } catch (err) {
    // The lists stay in this window's record, and the next change tries again.
    if (!told && client === of) tell(`Favourites, pins and tab sets stay on this computer for now. ${err instanceof Error ? err.message : String(err)}`);
    told = true;
    return;
  }
  if (!joined || client !== of) return;
  // Something was changed meanwhile: joined once more, against what both had before.
  if (!same(sharedOf(usePrefs.getState()), now)) return void (again = true);
  const lists = sharedOf(readLists(joined as Saved));
  keep({ desk: lists });
  if (!same(lists, now)) usePrefs.getState().set(lists);
}

/** Brings the window's lists and the vault's together, once more when asked meanwhile. */
export function followDesk(): Promise<void> {
  clearTimeout(timer);
  again = true;
  running ??= (async () => {
    while (again) {
      again = false;
      await joinOnce();
    }
  })().finally(() => (running = null));
  return running;
}

/** Stops following: another vault is opening, and its lists are not this one's. */
export function leaveDesk(): void {
  client = null;
  clearTimeout(timer);
}

/** Follows the vault that was just opened; `say` shows a sentence. */
export function openDesk(opened: VaultClient, say: (text: string) => unknown): Promise<void> {
  // A page's own window has none of these lists.
  if (inOwnWindow) return Promise.resolve();
  client = opened;
  tell = say;
  told = false;
  return followDesk();
}

usePrefs.subscribe((now, before) => {
  if (!client || SHARED.every((key) => now[key] === before[key])) return;
  // What was just joined comes back this way and is no change.
  if (same(sharedOf(now), sharedOf(readLists(was() as Saved)))) return;
  clearTimeout(timer);
  timer = setTimeout(() => void followDesk(), GATHER_MS);
});
