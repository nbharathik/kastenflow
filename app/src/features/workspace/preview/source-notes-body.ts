// The body of the preview's notes page for a PDF, after kasten-core's
// engine/source_notes/body.rs: where a quotation goes and how it is written.
// Text is only put in; what is on the page stays as it is.

import type { Highlight, SourceChapter } from "../../../lib/vault/source-types";
import { fenceAfter, type Fence } from "../links";
import { linkPath } from "./highlight-cards";

export const oneLine = (text: string) => text.split(/\s+/).filter(Boolean).join(" ");

/** One marked passage: its highlight with the whole text, and the ids of its parts. */
export interface Passage {
  highlight: Highlight;
  ids: string[];
}

/** The highlights as passages, by page and from the top; the parts of one that runs over pages are one. */
export function passages(highlights: readonly Highlight[]): Passage[] {
  const groups = new Map<string, Highlight[]>();
  for (const h of highlights) groups.set(h.group ?? h.id, [...(groups.get(h.group ?? h.id) ?? []), h]);
  const out = [...groups].map(([group, found]) => {
    const parts = found.sort((a, b) => a.page - b.page);
    const first = parts.find((part) => part.id === group) ?? parts[0]!;
    const comment = first.comment ?? parts.find((part) => part.comment)?.comment ?? null;
    const text = parts.length > 1 ? parts.map((part) => oneLine(part.text)).join(" ") : first.text;
    return { highlight: { ...first, text, comment }, ids: [first.id, ...parts.filter((part) => part !== first).map((part) => part.id)] };
  });
  const top = (h: Highlight) => Math.max(0, ...h.rects.map((r) => Math.max(r[1], r[3])));
  return out.sort((a, b) => a.highlight.page - b.highlight.page || top(b.highlight) - top(a.highlight));
}

/** Words that read as themselves on a page, on one line. */
function plain(text: string): string {
  return oneLine(text)
    .replace(/[\\*_`[\]<|$#]/g, "\\$&")
    .replace(/^[>+\-=:~]/, "\\$&")
    .replace(/^(\d{1,9})([.)])/, "$1\\$2");
}

/** A comment over its own lines, none of which starts a heading, a fence or a rule. */
const remark = (comment: string) =>
  comment
    .trim()
    .split(/\r?\n/)
    .map((line) => (/^\s*(#|=|---|```|~~~|\$\$|<|:::|\+\+\+)/.test(line) ? `\\${line.trimStart()}` : line.trimEnd()))
    .join("\n");

function quotation({ highlight: h }: Passage, target: string): string {
  const quote = `> ${plain(h.text) || "…"}\n>\n> [page ${h.page}](${target}#page=${h.page}&highlight=${h.id})\n`;
  const comment = remark(h.comment ?? "");
  return comment ? `${quote}\n${comment}\n` : quote;
}

/** The ids of the highlights that `body` links to. */
export const linked = (body: string): string[] => [...body.matchAll(/highlight=([A-Za-z0-9_-]+)/g)].map((m) => m[1]!);

interface Heading {
  level: number;
  /** The words of the headings it is under and its own, as they compare. */
  path: string[];
  start: number;
}

const key = (words: string) => oneLine(words.replace(/[\\*_`]/g, "")).toLowerCase();

function headings(body: string): Heading[] {
  const out: Heading[] = [];
  const above: { level: number; words: string }[] = [];
  let fence: Fence | null = null;
  let start = 0;
  for (const line of body.split("\n")) {
    const [after, marker] = fenceAfter(fence, line);
    fence = after;
    const found = !marker && !fence ? /^(#{1,6})\s+(.+?)(?:\s+#+)?\s*$/.exec(line) : null;
    if (found) {
      const level = found[1]!.length;
      while (above.length > 0 && above.at(-1)!.level >= level) above.pop();
      above.push({ level, words: key(found[2]!) });
      out.push({ level, path: above.map((h) => h.words), start });
    }
    start += line.length + 1;
  }
  return out;
}

/** `block` put in after the text that ends before `at`, a blank line on either side. */
function insert(body: string, at: number, block: string): string {
  const before = body.slice(0, at);
  const kept = before.trimEnd().length;
  const end = before.indexOf("\n", kept);
  const spot = kept === 0 ? 0 : end < 0 ? before.length : end + 1;
  const [head, tail] = [body.slice(0, spot), body.slice(spot)];
  const gap = head === "" ? "" : head.endsWith("\n") ? "\n" : "\n\n";
  return head + gap + block + (tail && !/^\r?\n/.test(tail) ? "\n" : "") + tail;
}

const endsWith = (path: string[], end: string[]) => end.length <= path.length && end.every((words, n) => words === path[path.length - end.length + n]);

function underChapter(body: string, chapters: SourceChapter[], at: number, block: string): string {
  const all = headings(body);
  const parent = (of: number) => chapters.findLastIndex((c, n) => n < of && c.depth < chapters[of]!.depth);
  const path = (of: number): string[] => (of < 0 ? [] : [...path(parent(of)), key(chapters[of]!.title)]);
  const heading = (of: number) => {
    const own = path(of);
    const there = all.findIndex((h) => endsWith(h.path, own));
    const alone = chapters.filter((c) => key(c.title) === own.at(-1)).length === 1;
    return there < 0 && alone ? all.findIndex((h) => h.path.at(-1) === own.at(-1)) : there;
  };
  const own = heading(at);
  // Before the chapters inside it, which have headings of their own.
  if (own >= 0) return insert(body, all[own + 1]?.start ?? body.length, block);
  const missing = [at];
  let up = parent(at);
  while (up >= 0 && heading(up) < 0) {
    missing.unshift(up);
    up = parent(up);
  }
  const over = up < 0 ? undefined : all[heading(up)];
  const end = over ? all.find((h) => h.start > over.start && h.level <= over.level)?.start : undefined;
  // Before the chapter that comes after it, when that is on the page.
  const after = chapters.flatMap((_, n) => (n > missing[0]! && parent(n) === parent(missing[0]!) ? (all[heading(n)] ?? []) : [])).find((h) => h.start < (end ?? body.length) && h.start > (over?.start ?? -1));
  const level = after?.level ?? (over ? over.level + 1 : 2);
  const titles = missing.map((of, n) => `${"#".repeat(Math.min(6, level + n))} ${plain(chapters[of]!.title)}\n\n`);
  return insert(body, after?.start ?? end ?? body.length, titles.join("") + block);
}

/** `body` with the passages put in, each under its chapter: the last one that starts on its page or before. */
export function withPassages(body: string, all: readonly Passage[], outline: readonly SourceChapter[], source: string, page: string): string {
  const chapters = outline.filter((c) => c.title.trim() !== "");
  const target = `${"../".repeat(page.split("/").length - 1)}${linkPath(source)}`;
  const groups = new Map<number, string[]>();
  for (const passage of all) {
    let best = -1;
    chapters.forEach((c, n) => {
      if (c.page <= passage.highlight.page && (best < 0 || chapters[best]!.page <= c.page)) best = n;
    });
    groups.set(best, [...(groups.get(best) ?? []), quotation(passage, target)]);
  }
  let out = body;
  for (const [at, texts] of [...groups].sort(([a], [b]) => a - b)) {
    const block = texts.join("\n");
    if (at >= 0) out = underChapter(out, chapters, at, block);
    else out = insert(out, chapters.length > 0 ? (headings(out)[0]?.start ?? out.length) : out.length, block);
  }
  return out;
}
