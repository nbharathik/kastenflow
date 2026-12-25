// "Start here": which of the first steps are done. A step ticks itself when
// the thing is there that was not there at the start; nothing is ever written
// into a note. What is done, and that the list was closed, is kept with this
// window's other things for the vault, on this computer only.

import { useEffect } from "react";
import { create } from "zustand";

import { exampleOpen } from "../../lib/example";
import type { NoteMeta } from "../../lib/vault/types";
import { useUnread } from "../chat/unread";
import { useDecks } from "../slides/store";
import { useWorkspace } from "../workspace/store";
import { keep, kept } from "../workspace/vault-window";
import { STEPS, type StepId } from "./places";

interface Record_ {
  /** The notes and decks that were there at the start (a starter kit's, the example's), by path. */
  had: string[];
  done: StepId[];
  closed: boolean;
}

interface StartState {
  record: Record_ | null;
  finish(...steps: StepId[]): void;
  close(): void;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** A vault with more notes than a starter kit brings is not a new one. */
const NEW_VAULT_NOTES = 15;

const save = (record: Record_) => keep({ startHere: record });

export const useStartHere = create<StartState>()((set, get) => ({
  record: null,
  finish(...steps) {
    const { record } = get();
    if (!record || record.closed) return;
    const more = steps.filter((s) => !record.done.includes(s));
    if (more.length === 0) return;
    const next = { ...record, done: [...record.done, ...more] };
    set({ record: next });
    save(next);
  },
  close() {
    const { record } = get();
    if (!record) return;
    const next = { ...record, closed: true };
    set({ record: next });
    save(next);
  },
}));

/** Whether the list shows on Home. */
export const useStarting = (): boolean => useStartHere((s) => s.record !== null && !s.record.closed);

const isRecord = (value: unknown): value is Record_ => {
  const r = value as Record_ | null;
  return typeof r === "object" && r !== null && Array.isArray(r.had) && Array.isArray(r.done) && typeof r.closed === "boolean";
};

/** Whether a vault was made just now: few notes, none of them older than a day. */
export function isNewVault(notes: readonly NoteMeta[], now = Date.now()): boolean {
  const own = notes.filter((n) => n.kind !== "template");
  return own.length <= NEW_VAULT_NOTES && own.every((n) => now - (Date.parse(n.created ?? "") || n.modified) < DAY_MS);
}

/** The steps that what is there now shows to be done. */
export function doneBy(had: ReadonlySet<string>, notes: readonly NoteMeta[], decks: readonly { path: string }[]): StepId[] {
  const fresh = notes.filter((n) => !had.has(n.path));
  const kind = (k: string) => fresh.some((n) => n.kind === k);
  const done: StepId[] = [];
  if (fresh.some((n) => n.kind === "page" && n.path !== TOUR)) done.push("page");
  if (kind("card")) done.push("note");
  if (kind("project")) done.push("project");
  if (decks.some((d) => !had.has(d.path))) done.push("slide");
  return done;
}

/** The Welcome page (engine/init.rs `TOUR_PATH`): asking for it is not writing one. */
const TOUR = "library/welcome-to-kasten.md";

/** A link to another page in a note's text. */
export const hasLink = (text: string): boolean => /\[\[[^[\]\n]+\]\]/.test(text);

/** Begins or takes up the list for the open vault, and ticks the steps as they are done, on whatever view that happens. */
function watch(): () => void {
  const { notes } = useWorkspace.getState();
  const saved = kept()?.startHere;
  if (isRecord(saved)) useStartHere.setState({ record: { ...saved, done: saved.done.filter((id) => STEPS.some((s) => s.id === id)) } });
  else {
    const fresh = !exampleOpen() && isNewVault(notes);
    // An older vault, or the example: nothing to begin, and nothing is remembered.
    useStartHere.setState({ record: fresh ? { had: notes.filter((n) => n.kind !== "template").map((n) => n.path), done: [], closed: false } : null });
    if (fresh) save(useStartHere.getState().record!);
  }
  const record = useStartHere.getState().record;
  if (!record || record.closed) return () => {};
  const had = new Set(record.had);
  const open = (id: StepId) => !useStartHere.getState().record?.done.includes(id);
  const look = () => useStartHere.getState().finish(...doneBy(had, useWorkspace.getState().notes, useDecks.getState().list));
  look();
  const stops = [
    useWorkspace.subscribe((state, before) => {
      if (state.notes === before.notes) return;
      look();
      if (!open("link")) return;
      const was = new Set(before.notes);
      const changed = state.notes.filter((n) => !was.has(n) && n.kind !== "template" && !had.has(n.path) && n.path !== TOUR);
      // One or two are what somebody wrote; more came from outside.
      if (changed.length > 2) return;
      for (const note of changed) {
        void state.client?.read(note.path).then(
          (file) => hasLink(file.text) && useStartHere.getState().finish("link"),
          () => {},
        );
      }
    }),
    useDecks.subscribe(look),
    useUnread.subscribe((state) => state.working > 0 && useStartHere.getState().finish("assistant")),
  ];
  return () => stops.forEach((stop) => stop());
}

export function useStartWatch(): void {
  const ready = useWorkspace((s) => s.ready);
  const client = useWorkspace((s) => s.client);
  useEffect(() => {
    if (ready && client) return watch();
  }, [ready, client]);
}
