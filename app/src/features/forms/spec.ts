// A form as its lines say it (docs/widgets.md, the part `form`): the tag its
// pages get, which properties are asked and in which order. What the tag has
// now decides the fields; a property that is gone is named and never lost
// from the lines by itself.

import type { PropDef, TagSchema } from "../../lib/vault/types";
import { all, one, yes } from "../widgets/model/table";
import type { Changes, Part } from "../widgets/model/types";

export interface Ask {
  key: string;
  required: boolean;
}

export interface FormSpec {
  title: string;
  /** Without its `#`; empty when the form does not say one yet. */
  tag: string;
  asks: readonly Ask[];
  /** Whether the page's text is asked too, last. */
  body: boolean;
  help: string;
}

const REQUIRED = /\s*\(required\)$/i;

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export function specOf(part: Part): FormSpec {
  const asks: Ask[] = [];
  for (const line of all(part, "ask")) {
    const key = line.replace(REQUIRED, "").trim();
    // The title is always asked, first.
    if (key === "" || same(key, "title") || asks.some((ask) => same(ask.key, key))) continue;
    asks.push({ key, required: REQUIRED.test(line) });
  }
  return { title: part.title, tag: (one(part, "tag") ?? "").trim().replace(/^#/, ""), asks, body: yes(part, "body"), help: one(part, "help") ?? "" };
}

export const askLine = ({ key, required }: Ask): string => (required ? `${key} (required)` : key);

/** The change of the lines that makes a form ask for these, in this order. */
export const asksChange = (asks: readonly Ask[]): Changes => ({ ask: asks.length > 0 ? asks.map(askLine) : null });

export interface FormField {
  def: PropDef;
  required: boolean;
}

/** What a form can ask of a tag: all it has, but for what is worked out. */
export const askable = (schema: TagSchema | null): PropDef[] => (schema?.properties ?? []).filter((def) => def.type !== "formula");

/** The fields the form shows, and the properties it asks for that the tag no longer has (or that can only be worked out). */
export function fieldsOf(spec: FormSpec, schema: TagSchema | null): { fields: FormField[]; missing: string[] } {
  const defs = askable(schema);
  const fields: FormField[] = [];
  const missing: string[] = [];
  for (const { key, required } of spec.asks) {
    const def = defs.find((d) => d.key === key) ?? defs.find((d) => same(d.key, key));
    if (!def) missing.push(key);
    else if (!fields.some((field) => field.def.key === def.key)) fields.push({ def, required });
  }
  return { fields, missing };
}

/** Asked at first in a new form; more than this is a questionnaire. */
const FIRST = 6;

/** The lines of a new form for a tag. */
export function newFormLines(tag: string, schema: TagSchema | null): string {
  const asks = askable(schema).slice(0, FIRST);
  return ["form", `tag: ${tag}`, ...asks.map((def) => `ask: ${def.key}`), ...(asks.length === 0 ? ["body: yes"] : [])].join("\n");
}

/** What a tag is called in a sentence: `reading-log` is “Reading log”. */
export function tagName(tag: string): string {
  const words = tag.replace(/^.*\//, "").replace(/[-_]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
