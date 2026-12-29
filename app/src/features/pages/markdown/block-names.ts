// The blocks of a page and their names (`^name`), read from its Markdown line
// by line: what `[[Page#^` offers, and what `![[Page#^name]]` shows. A name is
// at the end of a paragraph, a list item or a heading, or alone on a line under
// any other block. Code and equations are skipped, so nothing in them is one.

import { fenceAfter, type Fence } from "../../workspace/links";

/** A name at the end of a line, after a space, or the whole line. */
const NAME = /(?:^|\s)\^([A-Za-z0-9-]+)\s*$/;
const LONE = /^\s*\^([A-Za-z0-9-]+)\s*$/;
const ITEM = /^([ \t]*)([-*+]|\d{1,9}[.)])([ \t]+|$)/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+\S/;
const RULE = /^ {0,3}([-*_])[ \t]*(?:\1[ \t]*){2,}$/;
const UNDER = /^ {0,3}(?:=+|-+)[ \t]*$/;

export type BlockKind = "paragraph" | "heading" | "item" | "list" | "table" | "code" | "math" | "quote" | "toggle";

export interface MarkdownBlock {
  kind: BlockKind;
  /** Its lines, from 0, both included. */
  from: number;
  to: number;
  /** How far in it stands: a list item's words stand further in than its mark. */
  indent: number;
  name: string | null;
}

/** `line` without the name it ends in. */
export const withoutName = (line: string): string => line.replace(NAME, "");

const widthOf = (line: string) => /^[ \t]*/.exec(line)![0].replace(/\t/g, "    ").length;
const blank = (line: string | undefined) => line === undefined || line.trim() === "";
/** Whether a line starts something of its own, so that a paragraph above it ends. */
const starts = (line: string) => HEADING.test(line) || ITEM.test(line) || RULE.test(line) || /^ {0,3}>/.test(line) || /^\s*(?:`{3,}|~{3,}|\$\$)/.test(line) || /^\s*<\/?(?:details|summary)/i.test(line);
const isTable = (line: string, next: string | undefined) => line.includes("|") && /^\s*\|?\s*:?-+:?\s*(?:\|\s*:?-+:?\s*)*\|?\s*$/.test(next ?? "") && (next ?? "").includes("-") && (next ?? "").includes("|");

/** Every block of `markdown`, in order; a list as its items, and as a whole only where the list has a name. */
export function blocksOf(markdown: string): MarkdownBlock[] {
  const lines = markdown.split(/\r?\n/);
  const out: MarkdownBlock[] = [];
  /** The items the line is in, outermost first, and where the list began. */
  let items: MarkdownBlock[] = [];
  let list: MarkdownBlock | null = null;
  const toggles: number[] = [];
  const add = (kind: BlockKind, from: number, to: number, name: string | null = null): MarkdownBlock => {
    const block = { kind, from, to, indent: widthOf(lines[from]!), name };
    out.push(block);
    for (const item of items) item.to = Math.max(item.to, to);
    if (list) list.to = Math.max(list.to, to);
    return block;
  };
  const nameOf = (line: string) => NAME.exec(line)?.[1] ?? null;
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!;
    if (blank(line)) {
      i++;
      continue;
    }
    const indent = widthOf(line);
    const mark = ITEM.exec(line);
    if (!RULE.test(line) || mark === null) items = items.filter((item) => indent > item.indent);
    const lone = LONE.exec(line);
    if (lone && (blank(lines[i - 1]) || i === 0)) {
      const whole = items.length === 0 ? (list as MarkdownBlock | null) : null;
      const above = out[out.length - 1];
      if (whole) out.push({ ...whole, kind: "list", name: lone[1]! });
      else if (above) above.name ??= lone[1]!;
      if (items.length === 0) list = null;
      i++;
      continue;
    }
    if (items.length === 0 && !mark) list = null;
    const start = i;
    let fence: Fence | null = fenceAfter(null, line.trimStart())[0];
    if (fence) {
      for (i++; i < lines.length && fence; i++) fence = fenceAfter(fence, lines[i]!.trimStart())[0];
      add("code", start, i - 1);
    } else if (line.trim().startsWith("$$")) {
      const whole = line.trim().length > 4 && line.trim().endsWith("$$");
      if (!whole) for (i++; i < lines.length && !lines[i]!.trim().endsWith("$$"); ) i++;
      i = Math.min(i + 1, lines.length);
      add("math", start, i - 1);
    } else if (/^\s*<details/i.test(line)) {
      toggles.push(start);
      i++;
    } else if (/^\s*<\/details/i.test(line)) {
      add("toggle", toggles.pop() ?? start, start);
      i++;
    } else if (/^\s*<\/?summary/i.test(line) || /^\s*<!--.*-->\s*$/.test(line) || RULE.test(line)) {
      i++;
    } else if (HEADING.test(line)) {
      add("heading", start, start, nameOf(line.replace(/[ \t]+#+[ \t]*$/, "")));
      i++;
    } else if (/^\s*>/.test(line)) {
      while (i < lines.length && !blank(lines[i]) && (/^\s*>/.test(lines[i]!) || !starts(lines[i]!))) i++;
      add("quote", start, i - 1);
    } else if (isTable(line, lines[i + 1])) {
      while (i < lines.length && !blank(lines[i]) && lines[i]!.includes("|")) i++;
      add("table", start, i - 1);
    } else {
      i++;
      if (!mark || line.slice(mark[0].length).trim() !== "") {
        while (i < lines.length && !blank(lines[i]) && !starts(lines[i]!)) i++;
      }
      const under = !mark && UNDER.test(lines[i] ?? "");
      const block = add(mark ? "item" : under ? "heading" : "paragraph", start, under ? i : i - 1, nameOf(lines[i - 1]!));
      if (under) i++;
      if (mark) {
        list ??= { ...block, name: null };
        items.push(block);
      }
    }
  }
  return out;
}

/** The first line of a block with words in it, as Markdown: a list item without its mark, code without its fence. */
export function firstWords(lines: readonly string[], block: MarkdownBlock): string {
  const own = lines.slice(block.from, block.to + 1);
  if (block.kind === "code" || block.kind === "math") return own.slice(1, -1).find((line) => !blank(line))?.trim() ?? "";
  if (block.kind === "toggle") return own.map((line) => line.replace(/<\/?(?:details|summary)[^>]*>/gi, "").trim()).find((line) => line !== "") ?? "";
  if (block.kind === "quote") return own.map((line) => line.replace(/^[\s>]+(?:\[![\w-]+\][+-]?)?\s*/, "").trim()).map(withoutName).find((line) => line !== "") ?? "";
  if (block.kind === "table") return own[0]!.trim();
  const words: string[] = [];
  for (const line of own) {
    if (words.length > 0 && (blank(line) || starts(line))) break;
    words.push(line.trim().replace(ITEM, "").replace(/^\[[ xX]\]\s+/, "").replace(/^#{1,6}\s+/, ""));
  }
  return withoutName(words.join(" "));
}

/** `lines` without what they are all set in by. */
function outdented(lines: string[], indent: number): string[] {
  if (indent === 0) return lines;
  return lines.map((line) => {
    let at = 0;
    for (let width = 0; at < line.length && width < indent && /[ \t]/.test(line[at]!); at++) width += line[at] === "\t" ? 4 : 1;
    return line.slice(at);
  });
}

/** The Markdown of the block called `name` (with or without its `^`, in any case), without the name: a list item with the
 * items in it, a heading with its section. Null when the page has none. */
export function blockOf(markdown: string, name: string, section: (heading: string, line: number) => string | null): string | null {
  const wanted = name.trim().replace(/^\^/, "").toLowerCase();
  const lines = markdown.split(/\r?\n/);
  const block = blocksOf(markdown).find((one) => one.name?.toLowerCase() === wanted);
  if (!block) return quoted(lines, wanted);
  const own = lines.slice(block.from, block.to + 1);
  if (block.kind === "heading") {
    const under = section(own[0]!, block.from);
    if (under !== null) return under;
  }
  return outdented(own.map((line) => (NAME.exec(line)?.[1]?.toLowerCase() === wanted ? withoutName(line) : line)), block.indent).join("\n").trimEnd();
}

/** A name on a line inside a quote: the lines of the quote up to it, back to an empty one. */
function quoted(lines: readonly string[], wanted: string): string | null {
  const at = lines.findIndex((line) => /^\s*>/.test(line) && NAME.exec(line)?.[1]?.toLowerCase() === wanted);
  if (at < 0) return null;
  let from = at;
  while (from > 0 && /^\s*>\s*\S/.test(lines[from - 1]!)) from--;
  return withoutName(lines.slice(from, at + 1).join("\n")).trimEnd();
}
