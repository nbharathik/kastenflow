// The value of every part of a widget, and of the sums made from them. Worked
// out again whole on each change, which is quick: a widget has few parts.

import { nameOf, namesOf, slug } from "./names";
import { columnsOf, tableOf } from "./rows";
import type { Env, Outcome } from "./sums";
import { evaluate, figure } from "./sums";
import { all, num, numbersOf, one, optionOf, pick } from "./table";
import type { Part, PartPath, Value } from "./types";
import { amountOf, dayNumber } from "./values";

type Columns = Readonly<Record<string, Value>>;
export type Told = ReadonlyMap<string, Value | Columns>;

export interface Results {
  byPath: Map<string, Outcome>;
  byName(name: string): Value | undefined;
}

/** A path as the key of a map. */
export function keyOf(path: PartPath): string {
  return path.join(".");
}

/** The option of a choice that is picked, by its label, or by its value when no label fits. */
export function pickedOf(part: Part): { label: string; value: number | string } | undefined {
  const value = (one(part, "value") ?? "").trim().toLowerCase();
  if (value === "") return undefined;
  const options = all(part, "option").map(optionOf);
  const number = amountOf(value)?.value;
  return (
    options.find((option) => option.label.toLowerCase() === value) ??
    options.find((option) => String(option.value).toLowerCase() === value || (number !== undefined && option.value === number))
  );
}

/** The numbers of the steps that are ticked, of those there are. */
export function tickedOf(part: Part): number[] {
  const count = all(part, "step").length;
  return numbersOf(one(part, "done") ?? "").filter((step) => step <= count);
}

const titleOf = (part: Part) => part.title || nameOf(part) || part.kind;

function fieldValue(part: Part): Outcome {
  const text = one(part, "value") ?? "";
  if (text === "") return { value: null };
  const type = pick(part, "type");
  if (type === "text") return { value: text };
  if (type === "day") return dayNumber(text) === null ? { problem: `“${titleOf(part)}” is not a day` } : { value: text };
  const value = amountOf(text)?.value;
  return value === undefined ? { problem: `“${titleOf(part)}” is not a number` } : { value };
}

/** A part's own value; sums and tables are worked out elsewhere. Undefined for a part that has none. */
function ownValue(part: Part, told: Value | undefined): Outcome | undefined {
  switch (part.kind) {
    case "field":
      return fieldValue(part);
    case "slider":
      return { value: Math.max(num(part, "min")!, Math.min(num(part, "max")!, num(part, "value")!)) };
    case "choice": {
      const picked = pickedOf(part);
      return { value: picked ? (typeof picked.value === "number" ? picked.value : picked.label) : null };
    }
    case "counter":
      return { value: num(part, "value") ?? 0 };
    case "progress":
      return { value: pick(part, "from") ? (told ?? null) : (num(part, "value") ?? 0) };
    case "number":
      return { value: told ?? null };
    case "steps":
      return { value: tickedOf(part).length };
    default:
      return undefined;
  }
}

const isColumns = (told: Value | Columns | undefined): told is Columns => typeof told === "object" && told !== null && !Array.isArray(told);

export function results(root: Part, told: Told, today: string): Results {
  const names = namesOf(root);
  const byPath = new Map<string, Outcome>();
  const working = new Set<string>();
  const tables = new Map<string, Columns>();

  const columns = (part: Part): Columns => {
    const key = keyOf(part.path);
    const heard = told.get(key);
    const known = isColumns(heard) ? heard : (tables.get(key) ?? columnsOf(tableOf(part, today)));
    tables.set(key, known);
    return known;
  };

  const outcome = (part: Part): Outcome | undefined => {
    const key = keyOf(part.path);
    const known = byPath.get(key);
    if (known) return known;
    const heard = told.get(key);
    let found: Outcome | undefined;
    if (part.kind === "sum") {
      if (working.has(key)) return { problem: `“${titleOf(part)}” is worked out from itself` };
      working.add(key);
      found = evaluate(one(part, "formula") ?? "", env);
      working.delete(key);
    } else if (part.kind === "table") {
      // By its name alone a table is its first column, which `count` counts.
      found = { value: Object.values(columns(part))[0] ?? [] };
    } else {
      found = ownValue(part, isColumns(heard) ? undefined : heard);
    }
    if (found) byPath.set(key, found);
    return found;
  };
  const named = (name: string): Outcome | undefined => {
    const part = names.get(name);
    return part && outcome(part);
  };

  const env: Env = {
    today,
    get(name) {
      const found = named(name);
      return found && "value" in found ? found.value : undefined;
    },
    column(table, column) {
      const part = names.get(table);
      if (part?.kind !== "table") return undefined;
      const value = Object.entries(columns(part)).find(([name]) => slug(name) === slug(column))?.[1];
      return value === undefined || Array.isArray(value) ? value as readonly Value[] | undefined : [value];
    },
    title(name) {
      const part = names.get(name);
      return part && titleOf(part);
    },
    why(name) {
      const found = named(name);
      return found && "problem" in found ? found.problem : undefined;
    },
  };

  const walk = (part: Part): void => {
    outcome(part);
    part.parts.forEach(walk);
  };
  walk(root);
  return { byPath, byName: (name) => env.get(slug(name)) };
}

/** A part's value with its own unit and decimals. */
export function partFigure(part: Part, value: Value): string {
  return figure(value, { unit: one(part, "unit"), decimals: num(part, "decimals") });
}

/** Words with the values they name put in: `{pages}` or `{Pages read}`. A name nobody has stays as it is written, and so does `{{date}}`. */
export function filled(text: string, byName: (name: string) => Value | undefined, figureOf: (value: Value, name: string) => string = (value) => figure(value)): string {
  if (!text.includes("{")) return text;
  return text.replace(/(?<!\{)\{([^{}]+)\}(?!\})/g, (whole, inner: string) => {
    const name = slug(inner);
    const value = name === "" ? undefined : byName(name);
    return value === undefined ? whole : figureOf(value, name);
  });
}
