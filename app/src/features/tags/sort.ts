// The order of a view's rows. Each row's values are read once into keys and
// only the keys are compared, so a long table sorts quickly. What a property
// cannot hold (a word in a number property, a day that is none, an option that
// is gone) comes after what it can, and rows without a value last, whichever
// way the view is sorted. The core does the same (`tag_query/sort.rs`), and
// `fixtures/tables/view-cases.json` holds both to one answer.

import { dayOf, momentOf } from "../../lib/dates";
import type { NoteMeta, PropDef, TagView } from "../../lib/vault/types";
import { titleOf } from "../workspace/names";
import { naturalKey } from "./natural";
import { isEmpty, lower, numberOf, textOf, truthy, valueOf } from "./values";
import { shownValue, type Titles } from "./titles";

/** One value of one row: whether the property can hold it (0), cannot (1) or
 * has none (2), and what it is compared by: a number, then a text. */
interface Key {
  place: 0 | 1 | 2;
  size: number;
  text: string;
}

const NOTHING: Key = { place: 2, size: 0, text: "" };
const firstText = (value: unknown): string => textOf(Array.isArray(value) ? value[0] : value);

/** How a column's values become keys; made once per sort, not per row. */
function keyMaker(key: string, def: PropDef | undefined, titles: Titles): (note: NoteMeta) => Key {
  const kind = def?.type ?? (key === "modified" ? "number" : key === "created" || key === "updated" ? "stamp" : "text");
  const options = new Map((def?.options ?? []).map((o, at) => [lower(o), at]));
  // Rows share many values, so each text is made ready once.
  const ready = new Map<string, string>();
  const natural = (text: string): string => {
    let made = ready.get(text);
    if (made === undefined) ready.set(text, (made = naturalKey(text)));
    return made;
  };
  const byText = (place: 0 | 1, text: string): Key => ({ place, size: 0, text: natural(text) });
  const read = (value: unknown): Key => {
    switch (kind) {
      case "number":
      case "formula": {
        const size = numberOf(value);
        return size === null ? byText(1, firstText(value)) : { place: 0, size, text: "" };
      }
      // Stamps written in different places are in order as moments.
      case "stamp": {
        const at = momentOf(String(value));
        return at ? { place: 0, size: at, text: natural(textOf(value)) } : byText(1, firstText(value));
      }
      case "date":
        return byText(dayOf(value) === null ? 1 : 0, firstText(value));
      case "select": {
        const text = firstText(value);
        const at = options.get(text);
        return at === undefined ? byText(1, text) : { place: 0, size: at, text: natural(text) };
      }
      default:
        return byText(0, firstText(shownValue(value, def, titles)));
    }
  };
  return (note) => {
    const value = valueOf(note, key);
    // An unticked box is a value: it says no.
    if (kind === "checkbox") return { place: 0, size: truthy(value) ? 1 : 0, text: "" };
    return isEmpty(value) ? NOTHING : read(value);
  };
}

/** Each note's title as it sorts: a note is another object once it changed, so this holds for as long as the note does. */
const titleKeys = new WeakMap<NoteMeta, string>();

function titleKey(note: NoteMeta): string {
  let key = titleKeys.get(note);
  if (key === undefined) titleKeys.set(note, (key = naturalKey(titleOf(note))));
  return key;
}

const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function compareKeys(a: Key, b: Key, desc: boolean): number {
  if (a.place !== b.place) return a.place - b.place;
  const order = a.size - b.size || compareText(a.text, b.text);
  return desc ? -order : order;
}

/** Each id of a view's `order` with its place; null when there is no usable list. */
function byHand(order: unknown): Map<string, number> | null {
  if (!Array.isArray(order) || order.length === 0) return null;
  const rank = new Map<string, number>();
  for (const id of order) if (typeof id === "string" && !rank.has(id)) rank.set(id, rank.size);
  return rank;
}

/** `notes` in the view's order: its `sort` list, else the order a person put
 * the rows in by hand, with the others after them; titles break ties. */
export function sortRows(notes: readonly NoteMeta[], view: Pick<TagView, "sort" | "order">, defs: ReadonlyMap<string, PropDef>, titles: Titles): NoteMeta[] {
  const sorts = (view.sort ?? []).map(({ key, dir }) => ({ make: keyMaker(key, defs.get(key), titles), desc: dir === "desc" }));
  const rank = sorts.length === 0 ? byHand(view.order) : null;
  const rows = notes.map((note) => ({
    note,
    place: (note.id && rank?.get(note.id)) ?? Infinity,
    keys: sorts.map((s) => s.make(note)),
    title: titleKey(note),
  }));
  rows.sort((a, b) => {
    if (a.place !== b.place) return Number(a.place) - Number(b.place);
    for (let i = 0; i < sorts.length; i++) {
      const order = compareKeys(a.keys[i]!, b.keys[i]!, sorts[i]!.desc);
      if (order !== 0) return order;
    }
    return compareText(a.title, b.title) || compareText(a.note.path, b.note.path);
  });
  return rows.map((row) => row.note);
}
