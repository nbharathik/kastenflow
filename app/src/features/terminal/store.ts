// What each terminal is and how it is doing, by its own id. The id is in its
// tab's place, so a terminal is found again wherever its tab goes. Light on
// purpose: the tab strip reads it, and the emulator itself is in registry.ts.

import { create } from "zustand";

import { nextId, type Place } from "../workspace/layout";
import type { TerminalKind } from "./types";

export const TERMINAL_VIEW = "plugin:terminal" as const;

export type TerminalPhase = "starting" | "running" | "ended" | "failed";

export interface TerminalState {
  /** Its own id, which the tab's place carries. */
  id: string;
  kind: TerminalKind;
  phase: TerminalPhase;
  /** The app's id for it, once it runs. */
  backend: string | null;
  /** The session that is watched; null for a vault without history. */
  session: string | null;
  /** Works in a copy of the vault. */
  safe: boolean;
  /** What the program ended with, when it said. */
  code: number | null;
  /** Why it could not start. */
  problem: string | null;
  /** When it was started, in milliseconds since the Unix epoch. */
  since: number;
  /** What its program says it is at (title.ts). */
  title: string | null;
  /** A line was entered in it: a shell nobody used goes with its tab. */
  used: boolean;
}

interface Terminals {
  of: Readonly<Record<string, TerminalState>>;
  patch(id: string, change: Partial<TerminalState>): void;
  set(state: TerminalState): void;
  forget(id: string): void;
}

export const useTerminals = create<Terminals>()((set) => ({
  of: {},
  patch: (id, change) => set((s) => (s.of[id] ? { of: { ...s.of, [id]: { ...s.of[id], ...change } } } : s)),
  set: (state) => set((s) => ({ of: { ...s.of, [state.id]: state } })),
  forget: (id) =>
    set((s) => {
      if (!(id in s.of)) return s;
      const { [id]: _gone, ...of } = s.of;
      return { of };
    }),
}));

export const terminalState = (id: string): TerminalState | undefined => useTerminals.getState().of[id];
export const useTerminal = (id: string): TerminalState | undefined => useTerminals((s) => s.of[id]);

/** Its program is there, or on its way. */
export const isLive = (terminal: Pick<TerminalState, "phase"> | undefined): boolean => terminal?.phase === "running" || terminal?.phase === "starting";

const NAMES: Record<TerminalKind, string> = { "claude-code": "Claude Code", codex: "Codex", shell: "Terminal" };

/** What a tab with it is called. */
export const kindName = (kind: TerminalKind | null): string => (kind ? NAMES[kind] : "Terminal");

/** What it is called among others: a shell by its own name. */
export const runName = (kind: TerminalKind): string => (kind === "shell" ? "Shell" : NAMES[kind]);

/** How many run now, in a tab or without one. */
export const useRunningCount = (): number => useTerminals((s) => Object.values(s.of).filter(isLive).length);

// A terminal's place: "#terminal/claude-code/x1". The "#" says that it is no
// file (as for a tag's database), so no list of files looks for it; the kind
// is in it so that a saved tab knows its name before anything runs.
const PREFIX = "#terminal/";
const NEW = "new";

/** A place for a terminal that is not there yet; without a kind it opens at the start screen. */
export const newPlace = (kind: TerminalKind | null = null): Place => ({ view: TERMINAL_VIEW, path: `${PREFIX}${kind ?? NEW}/${nextId("x")}` });

/** The terminal's own id in a place. */
export const idIn = (place: Place): string | null => (place.view === TERMINAL_VIEW && place.path?.startsWith(PREFIX) ? (place.path.split("/")[2] ?? null) : null);

/** What ran (or runs) at a place. */
export function kindIn(place: Place): TerminalKind | null {
  const kind = place.path?.startsWith(PREFIX) ? place.path.split("/")[1] : undefined;
  return kind !== undefined && kind in NAMES ? (kind as TerminalKind) : null;
}

/** The same place, once it is known what runs there. */
export const placeFor = (id: string, kind: TerminalKind): Place => ({ view: TERMINAL_VIEW, path: `${PREFIX}${kind}/${id}` });
