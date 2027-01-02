// Where each kind of live thing says how it comes out of an export. A kind gives plain blocks when they say the same (a table for a
// database), a sharp picture when they cannot, and always words. Whoever adds a kind of block adds its line here and in `../kept/`;
// a test fails until both are there. Each answer is loaded only when a page holds such a thing.

import type { Target } from "@kastenflow/web-viewer/render";

import type { NoteMeta, VaultClient } from "../../../lib/vault/types";
import type { ExportJob, Still } from "../types";

/** A live thing in a page: an embed on a line of its own, or a fenced block that the app draws. */
export interface Thing {
  /** `![[target#part]]`: where it goes. Null for a fenced block. */
  target: Target | null;
  /** What was written after the `#`: a view, a section, a slide. */
  part: string;
  /** What the link reads. */
  label: string;
  /** A fenced block's language and text; "" for an embed. */
  lang: string;
  text: string;
  /** Set when the page it goes to is a smart page, whose Markdown is only its notes. */
  smart?: { path: string; id: string };
}

export interface StillContext extends ExportJob {
  client: VaultClient;
  notes: readonly NoteMeta[];
  /** The page the thing stands in. */
  from: string;
  theme: "light" | "dark";
  /** The local day, `2026-10-23`. */
  today: string;
}

export interface StillKind {
  /** Whether it answers for this thing. The first kind that says yes does. */
  is(thing: Thing, ctx: StillContext): boolean;
  /** Never throws for a thing that is only missing: it says so in the description. */
  load(): Promise<{ stillOf(thing: Thing, ctx: StillContext): Promise<Still> }>;
}

const file = (kind: string) => (thing: Thing) => thing.target?.to === "file" && thing.target.kind === kind;

/** Every kind of live thing, by name. An embedded page is not here: its own blocks are put in its place (`collect/expand.ts`). */
export const STILLS = {
  database: { is: (thing) => thing.target?.to === "tag", load: () => import("./database") },
  view: { is: (thing) => thing.target?.to === "view", load: () => import("./view") },
  deck: { is: file("deck"), load: () => import("./deck") },
  board: { is: file("board"), load: () => import("./board") },
  diagram: { is: file("diagram"), load: () => import("./diagram") },
  smart: { is: (thing) => thing.smart !== undefined, load: () => import("./smart") },
  file: { is: (thing) => thing.target?.to === "file", load: () => import("./file") },
} satisfies Record<string, StillKind>;

export type ThingKind = keyof typeof STILLS;

/** The kind that answers for `thing`, or null: then it stays what it is (code is code). */
export function kindOf(thing: Thing, ctx: StillContext): ThingKind | null {
  for (const [name, kind] of Object.entries(STILLS) as [ThingKind, StillKind][]) if (kind.is(thing, ctx)) return name;
  return null;
}

/** What stands for `thing`. One that cannot be read is its name and why, never a gap. */
export async function stillOf(kind: ThingKind, thing: Thing, ctx: StillContext): Promise<Still> {
  try {
    const { stillOf: make } = await (STILLS[kind] as StillKind).load();
    return await make(thing, ctx);
  } catch (err) {
    ctx.signal?.throwIfAborted();
    const title = thing.label || kind;
    return { title, description: `${title} could not be read: ${err instanceof Error ? err.message : String(err)}` };
  }
}
