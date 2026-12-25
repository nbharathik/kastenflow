// What the parts of one widget share, and how a part is kept from being drawn
// again while nothing it looked at has changed. Each part has its own scope,
// which notes what the part asks for; when the widget changes, only the parts
// whose answers are other ones get a new scope, and with it a new drawing.

import { createContext, useRef } from "react";

import { keyOf } from "../model/results";
import type { Env } from "../model/sums";
import type { Part, PartPath, Value } from "../model/types";
import type { WidgetHost, WidgetScope } from "./host";

type Result = { value: Value } | { problem: string } | undefined;

/** The widget as it is now. */
export interface Live {
  host: WidgetHost;
  root: Part;
  valueOf(name: string): Value | undefined;
  resultOf(path: PartPath): Result;
  env: Env;
  tell: WidgetScope["tell"];
}

export const LiveContext = createContext<Live | null>(null);

/** Whether two values, results or parts say the same. */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null || Array.isArray(a) !== Array.isArray(b)) return false;
  const [left, right] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = Object.keys(left);
  return keys.length === Object.keys(right).length && keys.every((key) => key in right && same(left[key], right[key]));
}

/** `next`, with every part that says the same as before being the very same object, so that it is not drawn again. */
export function keepParts(before: Part | null, next: Part): Part {
  if (!before) return next;
  const parts = next.parts.map((part, i) => keepParts(before.parts[i] ?? null, part));
  const kept = parts.length === before.parts.length && parts.every((part, i) => part === before.parts[i]);
  if (kept && before.kind === next.kind && before.title === next.title && same(before.path, next.path) && same(before.settings, next.settings)) return before;
  return { ...next, parts };
}

/** One part's scope: a new one only when something it asked for has changed. */
export function usePartScope(live: Live | null): WidgetScope | null {
  const now = useRef(live);
  now.current = live;
  const last = useRef<{ host: WidgetHost; scope: WidgetScope; stale(): boolean } | null>(null);
  if (!live) return null;
  if (last.current && last.current.host === live.host && !last.current.stale()) return last.current.scope;

  /** What was asked for, how to ask it again, and what it was. */
  const asked = new Map<string, { again(): unknown; was: unknown }>();
  const noted = <T>(key: string, again: () => T): T => {
    const was = again();
    asked.set(key, { again, was });
    return was;
  };
  let root: Part | null = null;
  const scope: WidgetScope = {
    host: live.host,
    get root() {
      return (root = now.current!.root);
    },
    valueOf: (name) => noted(`value ${name}`, () => now.current!.valueOf(name)),
    resultOf: (path) => noted(`result ${keyOf(path)}`, () => now.current!.resultOf(path)),
    outer: {
      get: (name) => noted(`get ${name}`, () => now.current!.env.get(name)),
      column: (table, column) => noted(`column ${table}.${column}`, () => now.current!.env.column(table, column)),
      title: (name) => noted(`title ${name}`, () => now.current!.env.title?.(name)),
      why: (name) => noted(`why ${name}`, () => now.current!.env.why?.(name)),
    },
    tell: (path, value) => now.current!.tell(path, value),
  };
  const stale = () =>
    (root !== null && root !== now.current!.root) ||
    [...asked.values()].some(({ again, was }) => !same(was, again()));
  last.current = { host: live.host, scope, stale };
  return scope;
}
