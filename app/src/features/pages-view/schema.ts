// The properties of the pages in a view: described by the schemas of their
// tags, by the view itself (its `properties`), or else by the values they have.
// The view keeps only what its own schema adds to that. Pure.

import type { NoteMeta, PropDef, TagSchema } from "../../lib/vault/types";
import { dayOf } from "../../lib/dates";
import { sameJson } from "./settings";

const TYPES = new Set(["text", "number", "select", "multi_select", "date", "checkbox", "url", "relation"]);
const lower = (text: string) => text.toLowerCase();
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The options of both, those of `a` first. */
function options(a: readonly string[], b: readonly string[]): string[] {
  const had = new Set(a.map(lower));
  return [...a, ...b.filter((option) => !had.has(lower(option)) && had.add(lower(option)))];
}

/** The definitions a view's `properties` setting holds; what is in no shape to use is left out. */
export function readProperties(value: unknown): PropDef[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw): PropDef[] => {
    if (!isRecord(raw) || typeof raw.key !== "string" || raw.key.trim() === "" || typeof raw.type !== "string" || !TYPES.has(raw.type)) return [];
    return [{ ...raw, key: raw.key, type: raw.type, options: Array.isArray(raw.options) ? raw.options.filter((o): o is string => typeof o === "string") : [] }];
  });
}

/** What the values pages have under one key say it is. */
function typeOf(values: readonly unknown[]): string {
  if (values.every((v) => typeof v === "number")) return "number";
  if (values.every((v) => typeof v === "boolean")) return "checkbox";
  if (values.some(Array.isArray)) return "multi_select";
  if (values.every((v) => typeof v === "string" && dayOf(v) !== null)) return "date";
  if (values.every((v) => typeof v === "string" && /^https?:\/\/\S+$/.test(v))) return "url";
  return "text";
}

/** The properties of `notes` without the view's own word: their tags' first, then those only their values tell of. */
export function propertiesOf(notes: readonly NoteMeta[], schemas: readonly TagSchema[]): PropDef[] {
  const defs = new Map<string, PropDef>();
  const used = new Set(notes.flatMap((note) => note.tags.map(lower)));
  for (const schema of schemas) {
    if (!used.has(lower(schema.name))) continue;
    for (const def of schema.properties) {
      const known = defs.get(def.key);
      if (!known) defs.set(def.key, def);
      else if (known.type === def.type && def.options.length > 0) defs.set(def.key, { ...known, options: options(known.options, def.options) });
    }
  }
  const values = new Map<string, unknown[]>();
  for (const note of notes) {
    for (const [key, value] of Object.entries(note.props)) {
      // A list of records or a table of its own is nothing a cell can show.
      if (defs.has(key) || value === null || value === "" || isRecord(value) || (Array.isArray(value) && value.some((v) => typeof v === "object"))) continue;
      const list = values.get(key);
      if (list) list.push(value);
      else values.set(key, [value]);
    }
  }
  for (const [key, list] of values) {
    const type = typeOf(list);
    defs.set(key, { key, type, options: type === "multi_select" ? options([], list.flat().map(String)) : [] });
  }
  return [...defs.values()];
}

/** The view's own definitions stand over the others'; choices are those of both. */
function over(found: readonly PropDef[], own: readonly PropDef[]): PropDef[] {
  const mine = new Map(own.map((def) => [def.key, def]));
  const known = new Set(found.map((def) => def.key));
  const both = found.map((def) => {
    const kept = mine.get(def.key);
    return kept ? { ...kept, options: kept.type === def.type ? options(kept.options, def.options) : kept.options } : def;
  });
  return [...both, ...own.filter((def) => !known.has(def.key))];
}

/** The schema a view of picked pages is drawn with. It is no tag's: nothing is ever saved under its name. */
export const schemaFor = (found: readonly PropDef[], own: readonly PropDef[]): TagSchema => ({ name: "", color: null, properties: over(found, own), views: [], path: "" });

/** Whether `next` adds or changes a formula: those belong to a tag, whose database works them out. */
export const changesFormula = (before: readonly PropDef[], next: readonly PropDef[]): boolean =>
  next.some((def) => def.type === "formula" && !sameJson(def, before.find((d) => d.key === def.key)));

/** What the view keeps so that its schema has the properties `next`: those that differ from what is `found` anyway, in the order it had them. */
export function ownAfter(found: readonly PropDef[], own: readonly PropDef[], next: readonly PropDef[]): PropDef[] {
  const wanted = new Map(next.map((def) => [def.key, def]));
  const before = new Map(over(found, own).map((def) => [def.key, def]));
  const known = new Map(found.map((def) => [def.key, def]));
  const kept = own.flatMap((def) => {
    const now = wanted.get(def.key);
    if (!now) return [];
    return sameJson(now, before.get(def.key)) ? [def] : sameJson(now, known.get(def.key)) ? [] : [now];
  });
  const had = new Set(own.map((def) => def.key));
  return [...kept, ...next.filter((def) => !had.has(def.key) && !sameJson(def, known.get(def.key)))];
}

export const STATUS_OPTIONS = ["Todo", "Doing", "Done"];

/** The Status a board starts with, under the key the pages use for one already if they do. */
export function statusFor(properties: readonly PropDef[]): PropDef {
  const key = properties.find((def) => lower(def.key) === "status")?.key ?? "status";
  return { key, type: "select", options: [...STATUS_OPTIONS] };
}
