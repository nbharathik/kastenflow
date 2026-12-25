// What a card says beside its values: a deadline gone by on a card not yet
// done, and the colour of the option it is coloured by. Pure.

import { isDoneIn } from "../../../../lib/done";
import type { NoteMeta, PropDef } from "../../../../lib/vault/types";
import { asDay } from "../../../calendar/dates";
import { optionSwatch } from "../../../panel/properties/schemas";
import { propOf } from "../../../panel/properties/values";
import type { ShownDef } from "../shown";

/** Date properties that say when something is due. */
const DEADLINE = /^(due|deadline|due[_ ]?date)$/i;

/** Whether this is a deadline gone by on a card not yet done. */
export function isLate(note: NoteMeta, { key, def }: ShownDef, today: string): boolean {
  if (def?.type !== "date" || !DEADLINE.test(key)) return false;
  const day = asDay(propOf(note.props, key));
  return day !== null && day < today && !isDoneIn(note.props);
}

/** A card's colour by the select `def` (the view's `color_by`), or null. */
export function toneOf(note: NoteMeta, def: PropDef | null): string | null {
  if (!def) return null;
  const raw = propOf(note.props, def.key);
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && value.trim() ? optionSwatch(value.trim(), def.options).fg : null;
}
