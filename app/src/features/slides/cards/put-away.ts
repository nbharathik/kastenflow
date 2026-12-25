// What a person has put away from the cards of the Slides page, kept with the vault's window. Each thing is put away by its own name, so
// a new comment or another change of the page is said again.

import { create } from "zustand";

import { keep, kept, openRecord } from "../../workspace/vault-window";
import { useWorkspace } from "../../workspace/store";

export type WaitKind = "proposals" | "comments" | "page";
type Away = Partial<Record<WaitKind, string[]>>;

const KEY = "deckPutAway";
/** Decks remembered; the one put away longest ago is said again. */
const MOST = 200;

function read(): Record<string, Away> {
  const saved = kept()?.[KEY];
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const lists = (value: unknown): Away =>
    Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {}).filter(([, ids]) => Array.isArray(ids) && ids.every((id) => typeof id === "string")));
  return Object.fromEntries(Object.entries(saved).map(([path, value]) => [path, lists(value)]));
}

export const usePutAway = create<{ vault: string | null; away: Record<string, Away> }>()(() => ({ vault: openRecord(), away: read() }));

/** Reads what another vault has put away when it is opened. */
export function openPutAway(): void {
  if (usePutAway.getState().vault !== openRecord()) usePutAway.setState({ vault: openRecord(), away: read() });
}

function set(path: string, value: Away | undefined): void {
  const { [path]: _before, ...others } = usePutAway.getState().away;
  const away = Object.fromEntries([...Object.entries(others), ...(value ? [[path, value] as const] : [])].slice(-MOST));
  usePutAway.setState({ away });
  keep({ [KEY]: away });
}

/** Puts these away, with an Undo. */
export function putAway(path: string, kind: WaitKind, ids: string[]): void {
  const before = usePutAway.getState().away[path];
  set(path, { ...before, [kind]: ids });
  useWorkspace.getState().toast("Put away until something new comes", {
    label: "Undo",
    run: () => {
      set(path, before);
      return true;
    },
  });
}
