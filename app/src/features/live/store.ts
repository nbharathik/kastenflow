// What came into each open page while it was open, until the person has
// looked at it: the bar on the page says so, and can take it back.

import { create } from "zustand";

import { joined } from "../changes/text-changes";

/** One change that came in: the page's text before it, and after. */
export interface Step {
  before: string;
  after: string;
}

export interface Came {
  /** The agents it came from; none when it was written outside the app. */
  clients: readonly string[];
  steps: readonly Step[];
}

interface LiveState {
  /** By the note's path. */
  came: Readonly<Record<string, Came>>;
  add(path: string, step: Step): void;
  /** Who wrote what came last, once it is known. */
  by(path: string, client: string): void;
  clear(path: string): void;
}

/** Each change keeps two texts of the page: past this many, the oldest count as looked at. */
const MOST = 40;

export const useLive = create<LiveState>()((set) => ({
  came: {},
  add: (path, step) =>
    set(({ came }) => {
      const was = came[path] ?? { clients: [], steps: [] };
      const last = was.steps.at(-1);
      // The page is open in two places, and both took it in.
      if (last && last.before === step.before && last.after === step.after) return {};
      return { came: { ...came, [path]: { ...was, steps: [...was.steps, step].slice(-MOST) } } };
    }),
  by: (path, client) =>
    set(({ came }) => {
      const was = came[path];
      return !was || was.clients.includes(client) ? {} : { came: { ...came, [path]: { ...was, clients: [...was.clients, client] } } };
    }),
  clear: (path) =>
    set(({ came }) => {
      const { [path]: gone, ...rest } = came;
      return gone ? { came: rest } : {};
    }),
}));

/** The page's text without what came in. What the person wrote since stays, also where it is in the same words. */
export function without(text: string, steps: readonly Step[]): string {
  return steps.reduceRight((now, { before, after }) => joined(after, now, before).text, text);
}
