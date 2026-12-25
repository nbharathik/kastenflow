// The page's comments as Word's own, on the words they quote. Where those are not found any more, a comment stands on the heading of
// its section, else on the page's title: none is lost.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import type { ExportComment } from "../types";
import { textOf } from "./text";
import { el, esc, textPart, val } from "./xml";

/** A comment's place in a line of text: the characters from `from` up to `to` of what `textOf` reads. */
export interface Mark {
  id: number;
  from: number;
  to: number;
}

/** Text a comment can stand on: the words themselves are the key, as every line of a page has a list of its own. */
interface Line {
  words: readonly Inline[];
  heading?: { level: number; text: string };
}

/** Every line of text of a page, in reading order. */
export function linesOf(blocks: readonly Block[], out: Line[] = []): Line[] {
  for (const block of blocks) {
    switch (block.type) {
      case "paragraph":
        out.push({ words: block.children });
        break;
      case "heading":
        out.push({ words: block.children, heading: { level: block.level, text: block.text } });
        break;
      case "list":
        for (const item of block.items) linesOf(item.children, out);
        break;
      case "columns":
        for (const column of block.columns) linesOf(column, out);
        break;
      case "table":
        for (const row of [block.head, ...block.rows]) for (const cell of row) out.push({ words: cell });
        break;
      case "callout":
        out.push({ words: block.title });
        linesOf(block.children, out);
        break;
      case "toggle":
        out.push({ words: block.summary });
        linesOf(block.children, out);
        break;
      case "quote":
        linesOf(block.children, out);
        break;
      default:
    }
  }
  return out;
}

const plain = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();

/** Where `quote` stands in `text`, however either is spaced; null when it does not. */
export function placeOf(text: string, quote: string): { from: number; to: number } | null {
  const words = quote.trim().split(/\s+/).filter(Boolean).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const found = words.length > 0 ? new RegExp(words.join("\\s+")).exec(text) : null;
  return found ? { from: found.index, to: found.index + found[0].length } : null;
}

/** The lines of the section called `name`: from its heading up to the next of the same level or above. */
function sectionLines(lines: readonly Line[], name: string): Line[] {
  const start = name ? lines.findIndex((l) => l.heading && plain(l.heading.text) === plain(name)) : -1;
  if (start < 0) return [];
  const end = lines.findIndex((l, i) => i > start && l.heading !== undefined && l.heading.level <= lines[start]!.heading!.level);
  return lines.slice(start, end < 0 ? undefined : end);
}

export class Comments {
  private readonly written: string[] = [];

  get empty(): boolean {
    return this.written.length === 0;
  }

  /** Finds a place for each comment of a page. `title` stands for the page's name, which is no part of its blocks. */
  place(comments: readonly ExportComment[], blocks: readonly Block[], title: readonly Inline[]): Map<readonly Inline[], Mark[]> {
    const marks = new Map<readonly Inline[], Mark[]>();
    if (comments.length === 0) return marks;
    const lines = linesOf(blocks).filter((line) => textOf(line.words).trim() !== "");
    for (const comment of comments) {
      const own = sectionLines(lines, comment.section);
      const put = (words: readonly Inline[], from: number, to: number) => {
        marks.set(words, [...(marks.get(words) ?? []), { id: this.write(comment), from, to }]);
      };
      // Words quoted over several lines are looked for by the first of those that is there.
      const quotes = comment.quote.split(/\r?\n/).filter((line) => line.trim() !== "");
      const found = quotes.some((quote) =>
        [...own, ...lines].some(({ words }) => {
          const at = placeOf(textOf(words), quote);
          if (at) put(words, at.from, at.to);
          return at !== null;
        }),
      );
      const fallback = own[0]?.words ?? title;
      if (!found) put(fallback, 0, textOf(fallback).length);
    }
    return marks;
  }

  private write(comment: ExportComment): number {
    const id = this.written.length;
    const author = comment.author.trim() || "Author";
    const time = comment.created === null ? Number.NaN : Date.parse(comment.created);
    const initials = author.split(/\s+/).map((word) => [...word][0] ?? "").join("").slice(0, 3).toUpperCase();
    const about = { "w:id": id, "w:author": author, "w:date": Number.isNaN(time) ? null : `${new Date(time).toISOString().slice(0, 19)}Z`, "w:initials": initials };
    const lines = comment.text.split(/\r?\n/).map((line, i) => {
      const mark = i === 0 ? el("w:r", null, `${el("w:rPr", null, val("w:rStyle", "CommentReference"))}<w:annotationRef/>`) : "";
      return el("w:p", null, el("w:pPr", null, val("w:pStyle", "CommentText")) + mark + el("w:r", null, el("w:t", { "xml:space": "preserve" }, esc(line))));
    });
    this.written.push(el("w:comment", about, lines.join("")));
    return id;
  }

  xml(): string {
    return textPart("w:comments", this.written.join(""));
  }
}

export const markStart = (id: number): string => el("w:commentRangeStart", { "w:id": id });
export const markEnd = (id: number): string => el("w:commentRangeEnd", { "w:id": id }) + el("w:r", null, el("w:rPr", null, val("w:rStyle", "CommentReference")) + el("w:commentReference", { "w:id": id }));
