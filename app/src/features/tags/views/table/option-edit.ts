// Changes to a property's list of options, as the property definitions to
// save. Only the schema changes: values already in notes are left as they are.
// Pure, unit tested.

import type { PropDef } from "../../../../lib/vault/types";
import { validKey } from "../../../panel/properties/values";
import { sameText } from "./format";

/** The property types that have a list of options. */
export const hasOptions = (type: string) => type === "select" || type === "multi_select";

/** `defs` with the options of `key` replaced; the same array when nothing differs. */
function withOptions(defs: readonly PropDef[], key: string, options: string[]): PropDef[] | null {
  const at = defs.findIndex((d) => d.key === key);
  if (at < 0 || JSON.stringify(defs[at]!.options) === JSON.stringify(options)) return null;
  return defs.map((d, i) => (i === at ? { ...d, options } : d));
}

const optionsOf = (defs: readonly PropDef[], key: string) => defs.find((d) => d.key === key)?.options ?? [];

/** Adds an option at the end; null when it is empty or the property has it. */
export function addOption(defs: readonly PropDef[], key: string, option: string): PropDef[] | null {
  const name = option.trim();
  const now = optionsOf(defs, key);
  if (!name || now.some((o) => sameText(o, name))) return null;
  return withOptions(defs, key, [...now, name]);
}

/** Renames an option in place; null when the name is empty, taken by another option, or unchanged. */
export function renameOption(defs: readonly PropDef[], key: string, from: string, to: string): PropDef[] | null {
  const name = to.trim();
  const now = optionsOf(defs, key);
  if (!name || name === from || now.some((o) => o !== from && sameText(o, name))) return null;
  return withOptions(
    defs,
    key,
    now.map((o) => (o === from ? name : o)),
  );
}

/** Moves an option one place up (-1) or down (1). */
export function moveOption(defs: readonly PropDef[], key: string, option: string, by: -1 | 1): PropDef[] | null {
  const now = optionsOf(defs, key).slice();
  const from = now.indexOf(option);
  const to = from + by;
  if (from < 0 || to < 0 || to >= now.length) return null;
  [now[from], now[to]] = [now[to]!, now[from]!];
  return withOptions(defs, key, now);
}

/** Takes an option off the list. */
export function removeOption(defs: readonly PropDef[], key: string, option: string): PropDef[] | null {
  return withOptions(
    defs,
    key,
    optionsOf(defs, key).filter((o) => o !== option),
  );
}

/** A property to add: its name and type, no options yet. Null when the name is empty, not a valid property name, "title", or taken. */
export function addProperty(defs: readonly PropDef[], name: string, type: string): { defs: PropDef[]; key: string } | null {
  const key = name.trim();
  if (!key || !validKey(key) || sameText(key, "title") || defs.some((d) => sameText(d.key, key))) return null;
  return { defs: [...defs, { key, type, options: [] }], key };
}
