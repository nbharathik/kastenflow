// Notion's peeks: a page shown beside the view it was picked in (a column of
// its own, which the view makes room for) or in the center (a dialog),
// without leaving the view. It keeps the way back through the pages seen in
// it, and which row of the list it was opened from.

import { create } from "zustand";

export type PeekSide = "center" | "side";

export interface Peek {
  path: string;
  mode: PeekSide;
}

/** A peek with its way back and forward: what Back closed and Forward opens again. */
export interface PeekTrail {
  peek: Peek;
  back: string[];
  forward: string[];
  row: string | null;
}

export interface OpenPeek {
  /** Going along a list: the page takes the place of the one shown, with no step in the way back. */
  along?: boolean;
  /** The row of the list this is, when it is one: where next and previous count from. */
  row?: string;
}

interface PeekState {
  peek: Peek | null;
  /** The pages seen in the open peek before this one, the last one last, and those gone back from, the next one first. */
  back: string[];
  forward: string[];
  /** The page picked in the list beside: a link followed in the peek leaves it. */
  row: string | null;
  /** The peek the last step back closed, and where: a step forward from there opens it again. */
  closed: { trail: PeekTrail; at: string } | null;
  /** The peek is becoming the full page. */
  growing: boolean;
  /** Shows `path`, in `mode` or the mode already open. */
  open(path: string, mode?: PeekSide, how?: OpenPeek): void;
  /** `at` says where a step back closed it, so that a step forward opens it again. */
  close(at?: string): void;
  /** Moves the open peek to the center or the side. */
  setMode(mode: PeekSide): void;
  /** One page back or forward among those seen in it; false when there is none. */
  step(way: "back" | "forward"): boolean;
  /** Opens the peek the last step back closed, as it was. */
  bringBack(): void;
  /** Follows pages that moved, by path. */
  follow(moves: ReadonlyMap<string, string>): void;
}

const MOST = 50;
const CLOSED = { peek: null, back: [], forward: [], row: null, closed: null, growing: false };

export const usePeek = create<PeekState>()((set, get) => ({
  ...CLOSED,
  open(path, mode, { along = false, row } = {}) {
    const { peek, back, forward, row: was } = get();
    const next = { path, mode: mode ?? peek?.mode ?? "center" };
    if (!peek) return set({ peek: next, back: [], forward: [], row: row ?? path, closed: null, growing: false });
    if (peek.path === path) return set({ peek: peek.mode === next.mode ? peek : next, row: row ?? was });
    if (along) return set({ peek: next, back, forward, row: row ?? path });
    set({ peek: next, back: [...back, peek.path].slice(-MOST), forward: [], row: row ?? was });
  },
  close(at) {
    const trail = trailOf();
    if (trail) set({ ...CLOSED, closed: at === undefined ? null : { trail, at } });
  },
  setMode(mode) {
    const peek = get().peek;
    if (peek && peek.mode !== mode) set({ peek: { ...peek, mode } });
  },
  step(way) {
    const { peek, back, forward } = get();
    const to = way === "back" ? back.at(-1) : forward[0];
    if (!peek || to === undefined) return false;
    const next = { ...peek, path: to };
    if (way === "back") set({ peek: next, back: back.slice(0, -1), forward: [peek.path, ...forward] });
    else set({ peek: next, back: [...back, peek.path], forward: forward.slice(1) });
    return true;
  },
  bringBack() {
    const { closed } = get();
    if (closed) set({ ...closed.trail, closed: null, growing: false });
  },
  follow(moves) {
    const { peek, back, forward, row } = get();
    if (!peek) return;
    const to = (path: string) => moves.get(path) ?? path;
    if (![peek.path, ...back, ...forward, row ?? ""].some((path) => moves.has(path))) return;
    set({ peek: { ...peek, path: to(peek.path) }, back: back.map(to), forward: forward.map(to), row: row && to(row) });
  },
}));

/** Whether a page is a row of the list the open peek stands beside. order.ts answers it once a peek has been opened: the window starts without that code. */
let inList: (path: string) => boolean = () => false;
export const isBeside = (path: string): boolean => get().peek !== null && inList(path);
export const answerBeside = (answer: typeof inList): void => void (inList = answer);
const get = () => usePeek.getState();

/** The open peek with its way back, to open it again later. */
export function trailOf(): PeekTrail | null {
  const { peek, back, forward, row } = usePeek.getState();
  return peek && { peek, back, forward, row };
}
