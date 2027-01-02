// A list's or a gallery's pages in the groups its view asks for, by the rules
// the table groups by (table/group.ts), and what a group's value is for a page
// made in it or dragged into it. Pure, but for the titles a relation names.

import { dayFrom, dayOf } from "../../../../lib/dates";
import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import type { Status } from "../../../../ui/StatusMark";
import { asList } from "../../../panel/properties/values";
import { statusDef } from "../../../pick/page-props";
import { valueOf } from "../../model";
import { groupId, groupSpec, partition, type GroupSpec, type Resolve } from "../table/group";

export interface PageGroup {
  /** The header's id in the list: none of the pages' paths looks like it. */
  head: string;
  id: string | null;
  label: string;
  paths: readonly string[];
}

/** The one place without a header: where pages of a list without groups are made. */
export const ALL = "";
export const headOf = (id: string | null): string => (id === null ? "group" : `group:${id}`);

/** What the view groups by, or null. The table's rules ask for a table. */
export const listSpec = (view: TagView, schema: TagSchema | null): GroupSpec | null => groupSpec({ ...view, type: "table" }, schema);

export const groupsOf = (notes: readonly NoteMeta[], spec: GroupSpec, resolve?: Resolve): PageGroup[] =>
  partition(notes, notes.map((n) => groupId(n, spec)), spec, resolve).map(({ id, label, items }) => ({ head: headOf(id), id, label, paths: items.map((n) => n.path) }));

/** A field every note has (when it was made, its project) is not a value to set. */
const settable = (spec: GroupSpec, schema: TagSchema | null) => schema?.properties.some((p) => p.key === spec.key) === true;

/** The property values of a page made in the group; null where the group is by something a page cannot be given. */
export function valuesIn(spec: GroupSpec, id: string | null, schema: TagSchema | null): Record<string, unknown> | null {
  if (!settable(spec, schema)) return null;
  // Said even so: a filter may imply another value.
  if (id === null) return { [spec.key]: null };
  switch (spec.kind) {
    case "checkbox":
      return { [spec.key]: id === "true" };
    case "multi_select":
    case "relation":
      return { [spec.key]: [id] };
    case "date": {
      const today = dayFrom(0);
      return { [spec.key]: today.startsWith(id) ? today : `${id}-01` };
    }
    default:
      return { [spec.key]: id };
  }
}

/** The value that takes a page into the group; undefined where the group is by something that is not set. In another month a page keeps its day and its time. Of several values only the one it is grouped by changes. */
export function valueToMove(note: NoteMeta, spec: GroupSpec, id: string | null, schema: TagSchema | null): unknown {
  if (!settable(spec, schema)) return undefined;
  if (id === null) return null;
  if (spec.kind === "checkbox") return id === "true";
  if (spec.kind === "select") return id;
  if (spec.kind === "date") {
    const now = valueOf(note, spec.key);
    const day = dayOf(now);
    if (typeof now !== "string" || !day || !now.startsWith(day)) return valuesIn(spec, id, schema)![spec.key];
    // The 31st in a month that has none is its last day.
    const [year, month] = id.split("-").map(Number);
    const last = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
    return `${id}-${String(Math.min(last, Number(day.slice(8)))).padStart(2, "0")}${now.slice(10)}`;
  }
  const rest = asList(valueOf(note, spec.key)).slice(1);
  return [id, ...rest.filter((item) => item.toLowerCase() !== id.toLowerCase())];
}

const WORDS: readonly [Status, RegExp][] = [
  ["done", /^(done|complete|completed|finished|shipped|closed)$/i],
  ["dropped", /^(dropped|cancell?ed|abandoned|won.t do|rejected)$/i],
  ["doing", /^(doing|in progress|in review|started|active|ongoing)$/i],
  ["someday", /^(someday|backlog|not planned|later|idea|maybe)$/i],
  ["todo", /^(to.?do|not started|open|next|planned|new)$/i],
];

/** The mark of a group of a status, where the status is a word everybody knows; null for a word of the person's own. */
export function markOf(spec: GroupSpec, id: string | null, schema: TagSchema | null): Status | null {
  if (id === null || statusDef(schema?.properties ?? [])?.key !== spec.key) return null;
  return WORDS.find(([, words]) => words.test(id.trim()))?.[0] ?? null;
}
