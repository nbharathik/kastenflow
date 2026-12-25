// What was filled in, and what becomes of it: the values as the vault holds
// them, or for each field that cannot be read a sentence that says why.
// Nothing is written while one of them stands.

import { absoluteAddress } from "../../lib/address";
import { readTyped, typedOver } from "../../lib/typed-day";
import type { PropDef } from "../../lib/vault/types";
import type { FormField } from "./spec";

/** One field: what was settled on, and what is typed and not settled yet. */
export interface Answer {
  value?: string | readonly string[] | boolean;
  text?: string;
}

export interface Entry {
  title: string;
  body: string;
  /** By the property's name. */
  answers: Readonly<Record<string, Answer>>;
}

export const EMPTY: Entry = { title: "", body: "", answers: {} };

const NONE: Answer = {};
export const answerOf = (entry: Entry, key: string): Answer => (Object.hasOwn(entry.answers, key) ? entry.answers[key]! : NONE);

const holds = ({ value, text }: Answer): boolean => Boolean(text?.trim()) || (Array.isArray(value) ? value.length > 0 : typeof value === "string" ? value.trim() !== "" : value === true);

export const isBlank = (entry: Entry): boolean => entry.title.trim() === "" && entry.body.trim() === "" && !Object.values(entry.answers).some(holds);

/** `entry` with the answer to `key` changed; an answer that says nothing is left out. */
export function withAnswer(entry: Entry, key: string, change: Answer): Entry {
  const next: Answer = { ...answerOf(entry, key), ...change };
  const answers = { ...entry.answers };
  if (holds(next)) answers[key] = next;
  else delete answers[key];
  return { ...entry, answers };
}

/** An answer as words, to show what was typed for a property that is gone. */
export function wordsOf({ value, text }: Answer): string {
  const settled = Array.isArray(value) ? value.join(", ") : typeof value === "string" ? value : value ? "ticked" : "";
  return [settled, text?.trim()].filter(Boolean).join(", ");
}

export type Problem = {
  text: string;
  /** Nothing was filled in where something must be: said once it was tried to add it, not while it is on its way. */
  missing?: true;
};

type Read = { value: unknown } | { problem: Problem };

const NUMBER = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i;

/** A number as people type one: `1250.5`, `1,250.75`, and `12,50` where the comma stands before one or two digits at the end. */
export function numberFrom(text: string): number | null {
  const typed = text.replace(/[\s\u00a0\u202f']/g, "");
  const plain = /^[-+]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(typed) ? typed.replace(/,/g, "") : /^[-+]?\d*,\d{1,2}$/.test(typed) ? typed.replace(",", ".") : typed;
  const n = NUMBER.test(plain) ? Number(plain) : NaN;
  return Number.isFinite(n) ? n : null;
}

const asked = "This has to be filled in";
const none = (required: boolean): Read => (required ? { problem: { text: asked, missing: true } } : { value: null });
const listOf = (value: Answer["value"]): string[] => (Array.isArray(value) ? [...value] : typeof value === "string" && value !== "" ? [value] : []);
const optionOf = (def: PropDef, text: string): string | undefined => def.options.find((o) => o.toLowerCase() === text.trim().toLowerCase());

/** The value one field stands for. */
export function readAnswer({ def, required }: FormField, answer: Answer, weekStart = 1): Read {
  const typed = answer.text?.trim() ?? "";
  const settled = typeof answer.value === "string" ? answer.value.trim() : "";
  switch (def.type) {
    case "number": {
      if (settled === "") return none(required);
      const n = numberFrom(settled);
      return n === null ? { problem: { text: `“${settled}” is no number` } } : { value: n };
    }
    case "checkbox":
      return answer.value === true ? { value: true } : required ? { problem: { text: "This has to be ticked", missing: true } } : { value: null };
    case "date": {
      if (typed === "") return settled === "" ? none(required) : { value: settled };
      const day = readTyped(typed, { weekStart, time: true });
      return day ? { value: typedOver(settled, day, true).value } : { problem: { text: `“${typed}” is no day that can be read. Try 2 oct or 2026-10-02` } };
    }
    case "url": {
      if (settled === "") return none(required);
      const address = /^mailto:\S+$/i.test(settled) ? settled : absoluteAddress(settled);
      return !/\s/.test(settled) && (/^mailto:/i.test(address) || /^https?:\/\/(localhost|[^/\s]+\.[^/\s]+)/i.test(address)) ? { value: address } : { problem: { text: `“${settled}” is no web address` } };
    }
    case "select": {
      const said = typed || settled;
      if (said === "") return none(required);
      if (def.options.length === 0) return { value: said };
      const option = optionOf(def, said);
      return option ? { value: option } : { problem: { text: `“${said}” is none of the choices` } };
    }
    case "multi_select": {
      const said = [...listOf(answer.value), ...(typed ? [typed] : [])];
      if (said.length === 0) return none(required);
      if (def.options.length === 0) return { value: [...new Set(said)] };
      const odd = said.find((one) => optionOf(def, one) === undefined);
      return odd === undefined ? { value: [...new Set(said.map((one) => optionOf(def, one)!))] } : { problem: { text: `“${odd}” is none of the choices` } };
    }
    case "relation": {
      if (typed) return { problem: { text: `Pick a page from the list, or take “${typed}” out` } };
      const items = listOf(answer.value);
      return items.length > 0 ? { value: items } : none(required);
    }
    default:
      return settled === "" ? none(required) : { value: settled };
  }
}

/** The title and the text of the page as fields of the form, by names no property can have. */
export const TITLE = "@title";
export const BODY = "@body";

export interface Checked {
  /** By field, in the order they are shown. */
  problems: ReadonlyMap<string, Problem>;
  /** The values to write; whole only without problems. */
  props: Record<string, unknown>;
}

export function check(fields: readonly FormField[], entry: Entry, weekStart = 1): Checked {
  const problems = new Map<string, Problem>();
  const props: Record<string, unknown> = {};
  if (entry.title.trim() === "") problems.set(TITLE, { text: asked, missing: true });
  for (const field of fields) {
    const read = readAnswer(field, answerOf(entry, field.def.key), weekStart);
    if ("problem" in read) problems.set(field.def.key, read.problem);
    else if (read.value !== null) props[field.def.key] = read.value;
  }
  return { problems, props };
}

/** What is left in the form once an entry was added: answers it does not ask for any more, which went into no page. */
export function rest(entry: Entry, fields: readonly FormField[]): Entry {
  const kept = Object.entries(entry.answers).filter(([key]) => !fields.some(({ def }) => def.key === key));
  return { title: "", body: "", answers: Object.fromEntries(kept) };
}
