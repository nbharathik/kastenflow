// What the Slides page's start row remembers for each vault: the designs used last, the row as it was shown last, and whether it is folded.
// It lies in the vault's window record (workspace/vault-window.ts): a convenience, never content.

import { useSyncExternalStore } from "react";

import { keep, kept, openRecord } from "../workspace/vault-window";

/** The design a blank deck has. A deck made in it says nothing about what the person likes. */
export const PLAIN = "Light";

/** One picture of the row: a built-in design by its name, or `mine:` and the path of a template of the person's own. */
export interface StartItem {
  id: string;
  title: string;
}

export interface StartKept {
  /** The designs decks were made in, the last one first. */
  used: readonly string[];
  /** The row as it was shown last, so that it is there again before anything is read. */
  row: readonly StartItem[];
  folded: boolean;
}

/** Designs remembered, and pictures of a row: more than the widest window shows. */
const MOST = 12;

function read(): StartKept {
  const saved = kept()?.slidesStart as Partial<Record<keyof StartKept, unknown>> | undefined;
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, MOST) : []);
  const isItem = (value: unknown): value is StartItem => typeof (value as StartItem | null)?.id === "string" && typeof (value as StartItem).title === "string";
  return { used: list(saved?.used).filter((id) => typeof id === "string"), row: list(saved?.row).filter(isItem), folded: saved?.folded === true };
}

/** What was read, and of which vault. */
let now: { vault: string | null; kept: StartKept } | null = null;
const listeners = new Set<() => void>();

/** What is remembered for the open vault. */
export function startKept(): StartKept {
  const vault = openRecord();
  if (now?.vault !== vault) now = null;
  now ??= { vault, kept: read() };
  return now.kept;
}

function change(patch: Partial<StartKept>): void {
  const next = { ...startKept(), ...patch };
  now = { vault: openRecord(), kept: next };
  keep({ slidesStart: next });
  for (const listener of [...listeners]) listener();
}

/** A deck was made in this design: it comes first from now on. */
export function noteDesign(id: string): void {
  if (id !== PLAIN) change({ used: [id, ...startKept().used.filter((each) => each !== id)].slice(0, MOST) });
}

export const keepRow = (row: readonly StartItem[]): void => change({ row: row.slice(0, MOST) });
export const foldStart = (folded: boolean): void => change({ folded });

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useStartKept = (): StartKept => useSyncExternalStore(subscribe, startKept);

/** For tests: reads again what the window's storage holds, as after a restart. */
export const resetStartKept = (): void => void (now = null);
