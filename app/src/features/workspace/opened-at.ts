// When each thing was opened last in this window, for the times and the order
// of Home's Recent. It is part of the window's record of the vault
// (vault-window.ts), as the list of what was opened is (recent.ts): a
// convenience, and nothing in the vault says it.

import { create } from "zustand";

import { keep, kept, openRecord } from "./vault-window";
import { worked } from "./worked";

/** Milliseconds by path. */
export type OpenedAt = Readonly<Record<string, number>>;

/** Things remembered; the one opened longest ago is forgotten first. */
const MOST = 100;

interface Held {
  at: OpenedAt;
  /** The record they are of; undefined before the first look. */
  of: string | null | undefined;
}

export const useOpenedAt = create<Held>()(() => ({ at: {}, of: undefined }));

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

function load(): OpenedAt {
  const saved = kept()?.openedAt;
  if (isObject(saved)) return Object.fromEntries(Object.entries(saved).filter((entry): entry is [string, number] => Number.isFinite(entry[1])));
  // An earlier version kept no times; what was worked on has some.
  return Object.fromEntries(worked().map((one) => [one.path, one.at]));
}

/** Those of the vault that is open, read once for each. */
export function openedAt(): OpenedAt {
  const now = openRecord();
  const held = useOpenedAt.getState();
  if (now === held.of) return held.at;
  const at = load();
  useOpenedAt.setState({ at, of: now });
  return at;
}

function put(at: OpenedAt): void {
  useOpenedAt.setState({ at });
  keep({ openedAt: at });
}

/** `path` is opened now. */
export function openedNow(path: string, now = Date.now()): void {
  const { [path]: _, ...others } = openedAt();
  const newest = Object.entries(others).sort((a, b) => b[1] - a[1]);
  put(Object.fromEntries([[path, now], ...newest.slice(0, MOST - 1)]));
}

/** Follows things that moved, by path. */
export function followOpened(moves: ReadonlyMap<string, string>): void {
  const at = openedAt();
  if (!Object.keys(at).some((path) => moves.has(path))) return;
  const moved: Record<string, number> = {};
  for (const [path, when] of Object.entries(at)) {
    const to = moves.get(path) ?? path;
    moved[to] = Math.max(moved[to] ?? 0, when);
  }
  put(moved);
}
