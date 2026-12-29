// What the talk's plugin keeps, and the messages it is sent.

import type { Node } from "@milkdown/kit/prose/model";
import { PluginKey } from "@milkdown/kit/prose/state";
import { DecorationSet } from "@milkdown/kit/prose/view";

import type { Span } from "../changed-span";
import type { SpokenRule } from "./api";
import type { Rule } from "./model";

/** Pages with more blocks than this have marks only near what is in view. */
export const MANY = 500;

/** Comments set aside while a key does its work, and where they go back. */
export interface Aside {
  nodes: Node[];
  /** Inside the block they belong to. */
  at: number;
  /** After that block, before it, or at the very top of the page. */
  put: "after" | "before" | "top";
}

export interface TalkState {
  /** The rule while the page is a talk, else null. */
  rule: Rule | null;
  drawn: DecorationSet;
  /** The block under the pointer, by where it starts. */
  hover: number | null;
  /** The stretch of a long page that has marks. */
  near: Span | null;
  aside: Aside | null;
}

export type TalkMeta = { talk: SpokenRule } | { hover: number | null } | { near: Span } | { aside: Aside | null } | { keep: true };

export const talkKey = new PluginKey<TalkState>("KASTEN_TALK");

export const EMPTY: TalkState = { rule: null, drawn: DecorationSet.empty, hover: null, near: null, aside: null };
