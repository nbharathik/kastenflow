// The pages two computers changed in the same place, as the window knows them,
// and what was chosen for them so far. The list is read again when files
// change from outside the window (which is how a sync brings a second version),
// and after one is settled. The choices last as long as the window does.

import { listen } from "@tauri-apps/api/event";
import { create } from "zustand";

import { inDemo } from "../../demo/flag";
import { inTauri } from "../../lib/api";
import type { ClashItem } from "../../lib/vault/sync-types";
import { useRevision } from "../workspace/revision";
import { useWorkspace } from "../workspace/store";
import { listClashes } from "./api";
import type { Choices } from "./choices";

interface ClashState {
  /** Null until it was read once. */
  list: ClashItem[] | null;
  /** By the path of either version, to look one up as a page is drawn. */
  byPath: ReadonlyMap<string, ClashItem>;
  /** What was chosen, by the copy. */
  chosen: Readonly<Record<string, Choices>>;
}

const NONE: ClashState = { list: null, byPath: new Map(), chosen: {} };

export const useClashes = create<ClashState>()(() => NONE);

export function setClashes(list: ClashItem[]): void {
  const byPath = new Map<string, ClashItem>();
  for (const item of list) for (const path of [item.path, item.copy]) if (!byPath.has(path)) byPath.set(path, item);
  useClashes.setState({ list, byPath });
}

export const keepChoices = (copy: string, choices: Choices): void => useClashes.setState((s) => ({ chosen: { ...s.chosen, [copy]: choices } }));

/** One is settled: it is off the list before the vault has been asked again. */
export function dropClash(copy: string): void {
  const { list, chosen } = useClashes.getState();
  const { [copy]: _settled, ...rest } = chosen;
  useClashes.setState({ chosen: rest });
  setClashes((list ?? []).filter((item) => item.copy !== copy));
}

let asked = 0;

/** Reads the list again. Throws when that fails; the last list stays. */
export async function loadClashes(): Promise<void> {
  const mine = ++asked;
  const list = await listClashes();
  // An answer to an earlier question comes too late.
  if (mine === asked) setClashes(list);
}

/** The same where nobody waits for it. */
export function refreshClashes(): void {
  if (!inTauri() && !inDemo()) return;
  loadClashes().catch(() => {
    // The last list stays, and the next change on disk asks again.
  });
}

/** Changes come in groups: the list is read once after them. */
const QUIET_MS = 500;

/** Keeps the list as the vault is, while the window is open; returns how to stop. */
export function watchClashes(): () => void {
  if (!inTauri()) return () => {};
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    clearTimeout(timer);
    timer = setTimeout(refreshClashes, QUIET_MS);
  };
  const { client } = useWorkspace.getState();
  if (client) soon();
  const stops = [
    useWorkspace.subscribe((now, was) => {
      if (now.client === was.client) return;
      asked++;
      useClashes.setState(NONE);
      if (now.client) soon();
    }),
    // What the window itself does (a page renamed, a copy put in the trash) can end one. Nothing is asked for while there is none.
    useRevision.subscribe((now, was) => {
      if (now.revision.all !== was.revision.all && useClashes.getState().byPath.size > 0) soon();
    }),
  ];
  const heard = listen("vault-changed", soon);
  return () => {
    clearTimeout(timer);
    stops.forEach((stop) => stop());
    void heard.then((stop) => stop(), () => {});
  };
}
