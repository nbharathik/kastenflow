// Finds the widget in a model's answer and writes it as the app reads it.
// Small models know what they want to show and get the form wrong; almost all
// of what they do can be put right here, without asking them again.

import { hasName, nameOf, slug } from "./names";
import { read } from "./read";
import type { Tree } from "./repair/loose";
import { json, lines } from "./repair/loose";
import { build } from "./repair/build";
import type { Part as Settled } from "./repair/settle";
import { every, get, set, settle } from "./repair/settle";
import type { Names } from "./repair/sums";
import { snake, translated } from "./repair/sums";
import { kindOfKey, squash } from "./repair/words";
import { calcOf, namesIn } from "./sums";
import { cells, infoOf, isBox, isKnown, LIMITS, num, one, optionOf, settingOf } from "./table";
import type { Part } from "./types";

export interface Repaired {
  source: string;
  /** What the answer says before and after the widget. */
  before: string;
  after: string;
}

interface Found {
  text: string;
  before: string;
  after: string;
  /** Nothing says where the widget ends. */
  open: boolean;
}

export function repair(answer: string, opts: { partial?: boolean } = {}): Repaired | null {
  const said = answer.replace(/<think>[\s\S]*?(?:<\/think>|$)/g, "").replace(/\r\n?/g, "\n");
  if (said.length > LIMITS.bytes * 2) return null;
  for (const found of [...fences(said), ...unfenced(said)]) {
    const source = strict(found, opts.partial === true);
    if (source !== null) return { source, before: outside(found.before), after: outside(found.after) };
  }
  return null;
}

/** The words round a widget, without a fence that held nothing else. */
function outside(text: string): string {
  return text.replace(/^\s*(?:`{3,}|~{3,})\w*\s*$/gm, "").trim();
}

/** The fenced blocks, those that say “widget” first. */
function fences(said: string): Found[] {
  const found: (Found & { info: string })[] = [];
  const all = said.split("\n");
  for (let at = 0; at < all.length; at++) {
    const [, marks, info = ""] = /^\s*(`{3,}|~{3,})\s*([^`]*)$/.exec(all[at]!) ?? [];
    // A block in a block of Markdown is the one that counts.
    if (!marks || /^(?:markdown|md)\b/i.test(info)) continue;
    let end = at + 1;
    while (end < all.length && !(all[end]!.trim().startsWith(marks) && /^[`~]+$/.test(all[end]!.trim()))) end++;
    // ```` ```widget counter: Water ```` says its first line beside the word.
    const beside = info.replace(/^\S+\s*/, "");
    const inner = all.slice(at + 1, end);
    found.push({
      info: info.toLowerCase(),
      text: [...(/^[a-z]+:/i.test(beside) ? [beside] : []), ...inner].join("\n"),
      before: all.slice(0, at).join("\n"),
      after: all.slice(end + 1).join("\n"),
      open: end >= all.length,
    });
    at = end;
  }
  return found.sort((a, b) => Number(b.info.startsWith("widget")) - Number(a.info.startsWith("widget")));
}

/** Whether a line begins a widget: a kind the app knows, and a line under it that belongs to such a part. */
function begins(line: string, following: () => string): boolean {
  const kind = /^([a-z]+)\s*(?::|$)/i.exec(line)?.[1]?.toLowerCase() ?? "";
  if (!isKnown(kind)) return false;
  const [, dash, key = ""] = /^\s*([-*•]\s+)?([a-z_]+)\s*(?::|$)/i.exec(following()) ?? [];
  return isBox(kind) && dash ? kindOfKey(key) !== undefined : settingOf(kind, key.toLowerCase()) !== undefined;
}

/** A widget that stands in the answer without a fence. */
function unfenced(said: string): Found[] {
  const all = said.split("\n");
  const found: Found[] = [];
  for (const [at, line] of all.entries()) {
    const rest = () => all.slice(at).join("\n");
    if (/^\s*[{[]\s*(?:$|["'{}\]])/.test(line)) {
      const from = rest();
      const end = from.search(/^[}\]]\s*$/m);
      const cut = end < 0 ? from.length : end + 1;
      found.push({ text: from.slice(0, cut), before: all.slice(0, at).join("\n"), after: from.slice(cut), open: end < 0 });
      break;
    }
    if (!begins(line, () => all.slice(at + 1).find((one) => one.trim() !== "") ?? "")) continue;
    let end = at + 1;
    for (let next = end; next < all.length; next++) {
      const text = all[next]!;
      if (text.trim() === "") continue;
      const gap = all[next - 1]!.trim() === "";
      const structured = /^\s*[-*•]\s+\S/.test(text) || /^\s*[\w ]{1,20}:/.test(text);
      if (!structured || (gap && !/^(?:\s+\S|[-*•]\s+[a-z]+:)/i.test(text))) break;
      end = next + 1;
    }
    found.push({ text: all.slice(at, end).join("\n"), before: all.slice(0, at).join("\n"), after: all.slice(end).join("\n"), open: end >= all.length });
    break;
  }
  return found;
}

function strict(found: Found, partial: boolean): string | null {
  let { text } = found;
  // While it streams in, only whole lines count.
  if (partial && found.open) text = text.slice(0, text.lastIndexOf("\n") + 1);
  // A number at the very end may have more digits to come, and nobody would see that it is another one.
  else if (found.open) text = text.replace(/\n[^\n]*(?:=|\|)\s*[\d.]+$/, "\n");
  if (text.trim() === "") return null;
  if (!found.open && isStrict(text)) return text;
  const tree: Tree = json(text) ?? { nodes: lines(text), cut: found.open };
  const cut = tree.cut || found.open;
  const roots = build(tree.nodes).map(settle);
  let [root] = roots;
  if (!root) return null;
  if (roots.length > 1) root = isBox(root.kind) ? { ...root, parts: [...root.parts, ...roots.slice(1)] } : { kind: "box", title: "", settings: [], parts: roots, id: "" };
  translateAll(root);
  if (cut) trimEnd(root);
  if (!whole(root)) return null;
  const source = written(root, 0).join("\n");
  return read(source).part ? source : null;
}

/** Whether the lines are in the strict form already, so that they stay as they are. */
function isStrict(text: string): boolean {
  const { part, problems } = read(text);
  if (!part || problems.length > 0) return false;
  const names = new Set<string>();
  const each = (one: Part): Part[] => [one, ...one.parts.flatMap(each)];
  const parts = each(part);
  for (const one of parts) if (hasName(one.kind)) names.add(nameOf(one));
  return parts.every((it) => {
    if (/^(["'*`]).*\1$/.test(it.title)) return false;
    if (it.settings.some(({ key, value }) => !isPlain(settingOf(it.kind, key)?.type, settingOf(it.kind, key)?.options, value))) return false;
    if (it.kind === "sum") return (namesIn(one(it, "formula") ?? "") ?? ["?"]).every((name) => names.has(name.split(".")[0]!));
    if (it.kind === "choice") {
      const options = it.settings.filter(({ key }) => key === "option").map(({ value }) => optionOf(value).label.toLowerCase());
      return options.includes(one(it, "value")?.toLowerCase() ?? "");
    }
    if (it.kind === "field") return (one(it, "type") ?? "number") !== "number" || /^(?:-?\d+(?:\.\d+)?)?$/.test(one(it, "value") ?? "");
    if (it.kind === "slider") return num(it, "min")! < num(it, "max")! && num(it, "value")! >= num(it, "min")! && num(it, "value")! <= num(it, "max")!;
    if (it.kind === "steps") return one(it, "step") !== undefined;
    return !isBox(it.kind) || it.parts.length > 0;
  });
}

function isPlain(type: string | undefined, options: readonly string[] | undefined, value: string): boolean {
  if (/^(["'`]).*\1$/.test(value) || value.includes("**")) return false;
  if (type === "number") return /^-?\d+(?:\.\d+)?$/.test(value);
  if (type === "calc") return namesIn(calcOf(value)?.formula ?? "") !== null;
  return type !== "choice" || options?.includes(value.toLowerCase()) === true;
}

const allOf = (part: Settled): Settled[] => [part, ...part.parts.flatMap(allOf)];

/** Gives every part its name and writes the formulas with those names. */
function translateAll(root: Settled): void {
  const names: Names = { of: new Map(), titles: [], columns: new Map() };
  const parts = allOf(root);
  const learn = (word: string, name: string) => {
    if (squash(word) !== "" && !names.of.has(squash(word))) names.of.set(squash(word), name);
  };
  const named = parts.filter((part) => hasName(part.kind));
  for (const part of named) {
    const title = slug(part.title);
    const id = snake(part.id);
    const name = id || title;
    if (name === "") continue;
    // A name is written only where the title does not say the same.
    if (name !== title) part.settings.push(["name", name]);
    learn(part.id, name);
    if (part.kind !== "table") continue;
    const columns = [...cells(get(part, "columns") ?? ""), ...every(part, "calc").map((calc) => calcOf(calc)?.title ?? "")];
    names.columns.set(name, new Map(columns.map((column) => [squash(column), slug(column)])));
  }
  for (const part of named) learn(part.title, snake(part.id) || slug(part.title));
  names.titles = titlesOf(named.map((part) => part.title));
  for (const part of parts) {
    if (part.kind === "sum") {
      const formula = get(part, "formula");
      if (formula !== undefined) set(part, "formula", translated(formula, names));
    }
    if (part.kind === "text") {
      const put = (text: string) => text.replace(/\{\{?\s*([^{}]+?)\s*\}?\}/g, (whole, name: string) => (names.of.has(squash(name)) ? `{${names.of.get(squash(name))}}` : whole));
      part.title = put(part.title);
      part.settings = part.settings.map(([key, value]) => [key, key === "more" ? put(value) : value]);
    }
    if (part.kind !== "table") continue;
    const columns = [...cells(get(part, "columns") ?? ""), ...every(part, "calc").map((calc) => calcOf(calc)?.title ?? "")];
    const own: Names = { of: new Map([...names.of, ...columns.map((column) => [squash(column), slug(column)] as const)]), titles: titlesOf([...columns, ...names.titles]), columns: names.columns };
    part.settings = part.settings.map(([key, value]) => {
      const calc = key === "calc" ? calcOf(value) : null;
      return [key, calc ? `${calc.title} = ${translated(calc.formula, own)}` : value];
    });
  }
}

/** The titles that are more than one word, the longest first, so that “Loan term” goes before “Loan”. */
function titlesOf(titles: readonly string[]): string[] {
  return titles.filter((title) => slug(title) !== "" && /[^\p{Alphabetic}\p{N}_]/u.test(title)).sort((a, b) => b.length - a.length);
}

/** Takes away what may have been cut off at the very end. */
function trimEnd(root: Settled): void {
  const names = new Set(allOf(root).map((part) => get(part, "name") ?? slug(part.title)));
  const line: Settled[] = [root];
  while (line[line.length - 1]!.parts.length > 0) line.push(line[line.length - 1]!.parts.at(-1)!);
  const last = line.pop()!;
  const up = line.pop();
  const formula = get(last, "formula");
  if (last.kind === "table" || last.kind === "chart") {
    const width = cells(get(last, "columns") ?? "").length;
    const end = last.settings.at(-1);
    if (end?.[0] === "row" && cells(end[1]).length < width) last.settings.pop();
  }
  const half =
    (last.kind === "sum" && (namesIn(formula ?? "") ?? [""]).some((name) => !names.has(name.split(".")[0]!))) ||
    (last.kind === "text" ? !/[.!?…:)}]$/.test(last.title) : last.settings.length === 0 && last.parts.length === 0);
  if (!half) return;
  if (up) up.parts.pop();
  else last.kind = "";
}

/** Whether a part has what it cannot do without; the parts in it that have not are taken out. */
function whole(part: Settled): boolean {
  const has = (key: string) => (get(part, key) ?? "") !== "";
  part.parts = part.parts.filter(whole);
  switch (part.kind) {
    case "sum":
      return has("formula");
    case "choice":
      return has("option");
    case "steps":
      return has("step");
    case "countdown":
      return has("to") || has("timer");
    case "text":
      return part.title !== "" || has("more");
    case "table":
    case "chart":
      return ["row", "table", "show", "state", "when", "by", "tag", "project", "page", "where"].some(has) || (part.kind === "table" && has("columns"));
    default:
      return isBox(part.kind) ? part.parts.length > 0 : isKnown(part.kind);
  }
}

function written(part: Settled, indent: number): string[] {
  const lead = " ".repeat(indent);
  const line = (text: string) => text.replace(/\s+/g, " ").trim();
  const known = infoOf(part.kind)!.settings;
  const settings = part.settings.filter(([key, value]) => known[key] && value !== "").map(([key, value]) => `${lead}${key}: ${line(value)}`);
  const parts = part.parts.flatMap((child) => {
    const [head = "", ...rest] = written(child, indent + 2);
    return [`${lead}- ${head.trimStart()}`, ...rest];
  });
  return [`${lead}${part.kind}${part.title ? `: ${line(part.title)}` : ""}`, ...settings, ...parts];
}
