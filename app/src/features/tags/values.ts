// Reading a note's values for a view: the property, or a field every note has,
// and what counts as empty, as ticked, as a number and as text.

import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";

/** A note's value for `key`: its property, else a built-in field. */
export function valueOf(note: NoteMeta, key: string): unknown {
  if (Object.hasOwn(note.props, key)) return note.props[key];
  switch (key) {
    case "title":
      return titleOf(note);
    case "created":
      return note.created;
    case "updated":
      return note.updated;
    case "modified":
      return note.modified;
    case "project":
      return note.project;
    case "type":
      return note.kind;
    case "tags":
      return note.tags;
    default:
      return null;
  }
}

export const lower = (s: string) => s.toLowerCase();
export const isEmpty = (value: unknown) => value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
export const textOf = (value: unknown): string => (Array.isArray(value) ? value.map(textOf).join(" ") : value === null || value === undefined ? "" : lower(String(value)));
export const truthy = (value: unknown) => value === true || value === "true";

const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/** A value as a number, or null when it is empty or not one. */
export const numberOf = (value: unknown): number | null => {
  const n = typeof value === "string" && NUMBER.test(value.trim()) ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
};
