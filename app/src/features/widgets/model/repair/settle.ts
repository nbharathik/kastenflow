// The settings of a part in the strict form: digits for numbers, one of the
// options for a choice, a line for each option, step and row.

import { calcOf } from "../sums";
import { cells, cellsLine, numbersOf, optionOf, settingOf, yesNo } from "../table";
import { amountOf, dayNumber, daysLine, daysOf, numberOf, secondsOf } from "../values";
import type { Rough } from "./build";
import type { Loose } from "./loose";
import { bare, listed } from "./loose";
import { snake } from "./sums";
import { choiceFor, settingFor, squash, unitFor } from "./words";

export interface Part {
  kind: string;
  title: string;
  /** In the order they were given. */
  settings: [key: string, value: string][];
  parts: Part[];
  /** What the answer calls it, when that is not its title. */
  id: string;
}

export const get = (part: Part, key: string): string | undefined => part.settings.find(([name]) => name === key)?.[1];
export const every = (part: Part, key: string): string[] => part.settings.filter(([name]) => name === key).map(([, value]) => value);

export function set(part: Part, key: string, value: string): void {
  const had = part.settings.find(([name]) => name === key);
  if (had) had[1] = value;
  else part.settings.push([key, value]);
}

const drop = (part: Part, key: string) => {
  part.settings = part.settings.filter(([name]) => name !== key);
};

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
/** Digits as the format writes them, never `1e21`. */
const digits = (value: number) => (Math.abs(value) >= 1e21 || (value !== 0 && Math.abs(value) < 1e-6) ? value.toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 12 }) : String(value));

/** What follows ` # ` in YAML is a remark. */
const noRemark = (text: string) => bare(text.replace(/\s+#\s.*$/, ""));

/** The words of a thing in a list: its line, or the value that names it. */
function wordsOf(node: Loose): string {
  if (node.kids.length === 0) return node.key === "" ? node.value : bare(node.raw);
  if (node.key !== "" && node.value !== "") return node.value;
  const named = node.kids.find((kid) => ["title", "label", "name", "text", "header", "step", "task", "item", "option", "key"].includes(squash(kid.key)));
  return named?.value || node.kids.map((kid) => kid.value).filter(Boolean).join(", ");
}

const kid = (node: Loose, ...keys: string[]) => (node.kids.length === 0 ? undefined : [node, ...node.kids].find((one) => keys.includes(squash(one.key)) && one.value !== "")?.value);

/** The things of a list, whether they stand under the key or on its line. */
function things(node: Loose): Loose[] {
  if (node.item) return [node];
  if (node.kids.length > 0) return node.kids;
  return node.value === "" ? [] : listed(node.value);
}

function optionLine(node: Loose): string {
  const label = kid(node, "label", "title", "name", "text", "option", "key") ?? wordsOf(node);
  const value = kid(node, "value", "factor", "rate", "amount", "number");
  const option = value !== undefined ? { label, value: numberOf(value) ?? value } : node.key !== "" && node.kids.length === 0 && squash(node.key) !== "option" ? { label: node.key, value: numberOf(node.value) ?? node.value } : optionOf(node.kids.length > 0 ? label : node.value);
  // `10%` as an option is the number 10 for the sums.
  const number = typeof option.value === "number" ? option.value : numberOf(option.label);
  if (number === undefined || (option.label === digits(number) && option.value === option.label)) return oneLine(option.label);
  return `${oneLine(option.label)} = ${digits(number)}`;
}

/** A row's cells: a list, a line, `Name: value`, or a thing with the columns as its keys. */
function rowCells(node: Loose, columns: readonly string[]): string[] {
  if (node.kids.length > 0) {
    const members = node.key !== "" && node.value !== "" ? [{ ...node, kids: [] }, ...node.kids] : node.kids;
    if (members.every((one) => one.item || one.key === "")) return members.map(wordsOf);
    const inner = members.length === 1 && members[0]!.kids.length > 0 ? members[0]! : null;
    if (inner) return rowCells({ ...inner, key: "", value: "" }, columns);
    const byName = columns.map((column) => members.find((one) => squash(one.key) === squash(column)));
    if (byName.some(Boolean)) return byName.map((one) => one?.value ?? "");
    return members.map((one) => one.value);
  }
  const text = node.key !== "" && !node.raw.includes("|") && squash(node.key) !== "row" ? "" : node.key !== "" && squash(node.key) !== "row" ? node.raw : node.value;
  if (text === "") return [node.key, node.value];
  if (text.includes("|")) return cells(text.replace(/^\s*\|/, "").replace(/(?<!\\)\|\s*$/, "")).map(bare);
  return text.split(/\s*[,;]\s*/).map(bare);
}

/** The rows, columns, worked out columns and totals of a table or chart. */
function grid(rough: Rough, part: Part): void {
  const given = (key: string) => rough.given.filter((one) => one.key === key).map((one) => one.from);
  const rows = given("row").flatMap((node) => (node.item || (squash(node.key) === "row" && !node.kids.some((one) => one.kids.length > 0)) ? [node] : node.kids.length > 0 ? node.kids : [node]));
  const heads = given("columns");
  let titles = heads.flatMap((node) => (node.kids.length > 0 ? node.kids.map(wordsOf) : rowCells({ ...node, key: "", raw: node.value }, [])));
  let keys = heads.flatMap((node) => node.kids.map((one) => kid(one, "key", "id", "field", "name") ?? wordsOf(one)));
  // The first row of a Markdown table is its head.
  if (titles.length === 0 && rows[0]?.raw.startsWith("|")) titles = rowCells(rows.shift()!, []);
  if (titles.length === 0 && rows[0] && rows[0].kids.length > 0 && rows[0].kids.every((one) => one.key !== "" && one.kids.length === 0)) {
    titles = [...(rows[0].key !== "" ? [rows[0].key] : []), ...rows[0].kids.map((one) => one.key)];
  }
  if (keys.length !== titles.length) keys = titles;
  const labels = given("labels").flatMap(things).map(wordsOf);
  let lines = rows.map((row) => rowCells(row, keys));
  // Labels in one list and values in another.
  if (labels.length > 0) lines = labels.map((label, index) => [label, lines.length === 1 ? (lines[0]![index] ?? "") : (lines[index]?.join("") ?? "")]);
  if (part.kind === "chart") lines = lines.map(([name = "", ...rest]) => [name, ...rest.map((cell) => (amountOf(cell) ? digits(amountOf(cell)!.value) : cell))]);
  const calcs = given("calc").flatMap((node) => {
    if (node.kids.length === 0) return [calcOf(node.value) ?? (node.key !== "" && squash(node.key) !== "calc" ? { title: node.key, formula: node.value } : null)];
    return (kid(node, "formula", "expression", "value") ? [node] : node.kids).map((one) => {
      const formula = kid(one, "formula", "expression", "value");
      if (formula) return { title: kid(one, "name", "title", "label", "column") ?? "", formula };
      return calcOf(one.value) ?? (one.key === "" ? null : { title: one.key, formula: one.value });
    });
  });
  const made = calcs.filter((calc) => calc !== null && calc.title !== "" && calc.formula !== "").map((calc) => calc!);
  // A worked out column that is among the titles too would stand there twice.
  const written = titles.filter((title) => !made.some((calc) => squash(calc.title) === squash(title)));
  const kept = lines.map((line) => line.filter((_, index) => !titles[index] || written.includes(titles[index]))).filter((line) => line.some((cell) => cell !== ""));
  // A row longer than the head gets columns without a title.
  while (titles.length > 0 && kept.some((line) => line.length > written.length)) written.push("");
  if (titles.length > 0) part.settings.push(["columns", cellsLine(written)]);
  for (const line of kept) part.settings.push(["row", cellsLine(line)]);
  for (const calc of made) part.settings.push(["calc", `${oneLine(calc.title).replaceAll("=", "")} = ${oneLine(calc.formula)}`]);
  const total = given("total")[0];
  const line = total && totals(total, [...written, ...made.map((calc) => calc.title)], kept);
  if (line) part.settings.push(["total", line]);
}

/** What stands under each column: from its cells, one word for all columns with numbers, or the names of columns. */
function totals(node: Loose, titles: readonly string[], rows: readonly string[][]): string {
  const how = (text: string) => choiceFor(["sum", "average"], text) ?? "";
  const numeric = (index: number) => index >= (rows[0]?.length ?? 0) || (rows.length > 0 && rows.every((row) => numberOf(row[index] ?? "") !== undefined));
  const under = (test: (index: number) => string) => {
    const line = titles.map((_, index) => test(index));
    return line.some(Boolean) ? line.join(" | ").trim() : "";
  };
  if (node.kids.length > 0 && node.kids.some((one) => one.key !== "")) return under((index) => how(node.kids.find((one) => squash(one.key) === squash(titles[index]!))?.value ?? ""));
  const words = node.kids.length > 0 ? node.kids.map(wordsOf) : node.value.includes("|") ? cells(node.value) : node.value.split(/\s*,\s*/);
  if (words.length === titles.length && titles.length > 1) return under((index) => how(words[index]!));
  if (words.some((one) => titles.some((title) => squash(title) === squash(one)))) return under((index) => (words.some((one) => squash(one) === squash(titles[index]!)) ? "sum" : ""));
  const all = how(words[0] ?? "") || (yesNo(words[0] ?? "") ? "sum" : "");
  return under((index) => (all !== "" && numeric(index) ? all : ""));
}

/** The steps, and which of them are ticked. */
function checklist(rough: Rough, part: Part): void {
  const ticked = new Set<number>();
  let count = 0;
  for (const { from } of rough.given.filter((one) => one.key === "step")) {
    for (const thing of from.item || squash(from.key) === "step" ? [from] : things(from)) {
      const text = thing.item || thing.kids.length > 0 ? wordsOf(thing) : thing.value;
      const [, mark, rest = ""] = /^\[([ xX✓]?)\]\s*(.*)$/.exec(text) ?? [undefined, undefined, text];
      if (oneLine(rest) === "") continue;
      part.settings.push(["step", oneLine(bare(rest))]);
      count++;
      if (mark?.trim() || yesNo(kid(thing, "done", "checked", "completed") ?? "")) ticked.add(count);
    }
  }
  const steps = every(part, "step").map(squash);
  for (const { from } of rough.given.filter((one) => one.key === "done")) {
    const words = from.kids.length > 0 ? from.kids.map(wordsOf) : from.value.split(",");
    for (const one of words) for (const number of steps.includes(squash(one)) ? [steps.indexOf(squash(one)) + 1] : numbersOf(one)) if (number <= count) ticked.add(number);
  }
  if (ticked.size > 0) part.settings.push(["done", [...ticked].sort((a, b) => a - b).join(", ")]);
}

function dayFrom(text: string): string | null {
  const [, day = "", time] = /(\d{4}-\d{2}-\d{2})(?:[T ]+(\d{2}:\d{2}))?/.exec(text) ?? [];
  if (dayNumber(day) !== null) return time ? `${day} ${time}` : day;
  // “31 December 2026”: a month in words cannot be read the wrong way round.
  if (!/[a-z]{3}/i.test(text) || !/\d{4}/.test(text)) return null;
  const parsed = Date.parse(`${text.replace(/(\d)(?:st|nd|rd|th)\b/gi, "$1")} UTC`);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString().slice(0, 10);
}

function duration(seconds: number): string {
  const parts = [`${Math.floor(seconds / 3600)}h`, `${Math.floor((seconds % 3600) / 60)}m`, `${seconds % 60}s`];
  return parts.filter((part) => !part.startsWith("0")).join(" ");
}

/** One value by the type of its setting; null when it says nothing that can be used. */
function settled(part: Part, key: string, node: Loose): string | null {
  const info = settingOf(part.kind, key)!;
  const text = node.kids.length > 0 ? node.kids.map(wordsOf).join(", ") : node.value;
  const plain = noRemark(text);
  switch (info.type) {
    case "number": {
      const amount = amountOf(plain);
      if (!amount) return null;
      if (amount.unit && settingOf(part.kind, "unit") && !get(part, "unit")) set(part, "unit", unitFor(amount.unit));
      return digits(Math.min(info.max ?? Infinity, Math.max(info.min ?? -Infinity, amount.value)));
    }
    case "yesno": {
      const yes = yesNo(plain);
      return yes === undefined ? null : yes ? "yes" : "no";
    }
    case "choice":
      return choiceFor(info.options ?? [], plain) ?? null;
    case "moment":
      return dayFrom(plain);
    case "duration": {
      const seconds = secondsOf(plain);
      return seconds === null ? null : duration(seconds);
    }
    case "days":
      return daysLine(daysOf(text)) || null;
    case "name":
      return snake(plain) || null;
    default:
      return oneLine(key === "unit" ? unitFor(plain) : text) || null;
  }
}

/** A field says what is typed in it by its value too. */
function field(part: Part): void {
  const value = get(part, "value");
  if (value === undefined) return;
  const type = get(part, "type");
  const amount = amountOf(noRemark(value));
  if (type === "day" || (!type && dayFrom(value) !== null)) {
    const day = dayFrom(value)?.slice(0, 10);
    if (day) set(part, "value", day);
    else drop(part, "value");
    set(part, "type", "day");
  } else if (type !== "text" && amount) {
    set(part, "value", digits(amount.value));
    if (amount.unit && !get(part, "unit")) set(part, "unit", unitFor(amount.unit));
  } else if (type === "number") drop(part, "value");
  else set(part, "type", "text");
}

function choice(part: Part): void {
  const value = get(part, "value");
  const options = every(part, "option").map(optionOf);
  if (options.length === 0) return;
  const number = value === undefined ? undefined : numberOf(value);
  const picked = value !== undefined && (options.find((option) => squash(option.label) === squash(value)) ?? options.find((option) => number !== undefined && option.value === number));
  // One that is picked gives the sums something to begin with.
  set(part, "value", (picked || options[0]!).label);
}

/** The ends of a slider hold its value. */
function slider(part: Part): void {
  const value = Number(get(part, "value") ?? 0);
  const [min, max] = [Number(get(part, "min") ?? 0), Number(get(part, "max") ?? 100)];
  if (value < min || (min >= max && !get(part, "min"))) set(part, "min", digits(Math.min(value, 0)));
  if (value > max || Number(get(part, "min") ?? 0) >= max) set(part, "max", digits(10 ** Math.ceil(Math.log10(Math.max(1, Math.abs(value), Math.abs(min)) * 1.0001))));
  if (Number(get(part, "step") ?? 1) <= 0) drop(part, "step");
  // Steps of one would pass by a value between them.
  if (!get(part, "step") && !Number.isInteger(value)) set(part, "step", digits(10 ** -Math.min(3, (String(value).split(".")[1] ?? "").length)));
}

/** The kind a part should have had, by what it was given. */
function kindFor(rough: Rough): string {
  const value = (...keys: string[]) => rough.given.find((one) => keys.includes(one.key))?.from.value;
  const asks = rough.given.some((one) => ["show", "state", "when", "take", "property", "source", "query", "filter"].includes(one.key));
  switch (rough.kind) {
    case "metric":
      return !asks && value("formula", "expression", "value") !== undefined ? "sum" : "number";
    case "number":
      if (rough.given.some((one) => squash(one.from.key) === "formula")) return "sum";
      return !asks && rough.given.some((one) => ["value", "min", "max", "default", "placeholder"].includes(squash(one.from.key))) ? "field" : "number";
    case "progress": {
      const now = value("value");
      return now && !amountOf(now) && !value("from") ? "sum" : "progress";
    }
    default:
      return rough.kind;
  }
}

const LISTS = ["option", "step", "row", "columns", "calc", "total", "labels"];

export function settle(rough: Rough): Part {
  const kind = kindFor(rough);
  const [title = "", ...more] = bare(rough.title.replace(/^#+\s*/, "")).split(/\n+/);
  const part: Part = { kind, title: oneLine(title), settings: [], parts: rough.parts.map(settle), id: "" };
  // Another kind has other names for the same words.
  const given = kind === rough.kind ? rough.given : rough.given.map((one) => ({ ...one, key: settingFor(kind, one.from.key) ?? one.key }));
  for (const line of more) part.settings.push(["more", oneLine(line)]);
  for (const { key, from } of given) {
    if (!settingOf(kind, key)) {
      if (["name", "id", "key"].includes(squash(from.key))) part.id = from.value;
      continue;
    }
    if (settingOf(kind, key)!.type === "name") part.id = from.value;
    else if (["table", "chart"].includes(kind) && LISTS.includes(key)) continue;
    else if (kind === "steps" && (key === "step" || key === "done")) continue;
    else if (key === "option") {
      for (const thing of from.item || squash(from.key) === "option" ? [from] : things(from)) part.settings.push(["option", optionLine(thing)]);
    } else if (settingOf(kind, key)!.repeat) {
      for (const thing of from.item || from.kids.length === 0 ? [from] : from.kids) {
        const line = repeated(key, thing);
        if (line) part.settings.push([key, line]);
      }
    } else if (get(part, key) === undefined) {
      const value = settled(part, key, from);
      if (value !== null) part.settings.push([key, value]);
    }
  }
  if (kind === "table" || kind === "chart") grid(rough, part);
  if (kind === "steps") checklist(rough, part);
  if (kind === "field") field(part);
  if (kind === "choice") choice(part);
  if (kind === "slider") slider(part);
  if (kind === "button" && !get(part, "text") && !get(part, "ask") && !/list$/.test(get(part, "do") ?? "")) part.settings.push(["ask", "yes"]);
  if (kind === "countdown" && !get(part, "to") && !get(part, "timer")) {
    const value = rough.given.find((one) => one.from.value !== "")?.from.value ?? "";
    const seconds = secondsOf(part.title);
    if (seconds !== null) [part.title, part.settings] = ["", [["timer", duration(seconds)], ...part.settings]];
    else if (secondsOf(value) !== null) set(part, "timer", duration(secondsOf(value)!));
  }
  // Some call the title `name`; an id has neither capitals nor spaces.
  if (part.title === "" && part.id !== "") part.title = /[\s\p{Lu}]/u.test(part.id) && !/^[a-z]/.test(part.id) ? part.id : titled(part.id);
  return part;
}

/** `loan_amount` as “Loan amount”. */
function titled(id: string): string {
  const words = snake(id).replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A zone, a paragraph or `where`, each on its own line. */
function repeated(key: string, node: Loose): string {
  const own = squash(node.key) === key || node.key === "" || squash(node.key) === `${key}s`;
  if (key === "more") return oneLine(node.key === "" || own ? node.value : node.raw);
  const name = kid(node, "name", "label", "title", "city", "property", "field");
  const value = kid(node, "zone", "timezone", "tz", "value");
  if (value) return name ? `${name} = ${value}` : value;
  // `where: status: Doing`
  if (key === "where" && own && !node.value.includes("=")) return oneLine(node.value.replace(/\s*:\s*/, " = "));
  return oneLine(own ? node.value : `${node.key} = ${node.value}`);
}
