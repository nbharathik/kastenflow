// A list pasted in a title of the outline is slides: each line at the outermost level is a title, and what is under it is that slide's
// text. Lines without a mark over lines with one (`Method`, then `- one`) are read the same way, and so are headings.

import type { EditorSession } from "../session/session.ts";
import { guardStart } from "./markdown.ts";
import { bodyElement, titleElement } from "./titles.ts";
import { textLayoutOf } from "./write.ts";

export interface PastedSlide {
  title: string;
  /** The lines under it, from the outermost, as items of a list. */
  points: { level: number; text: string }[];
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
/** The space before a line, its mark (`-`, `*`, a dot, `1.`) if it has one, and its words. */
const LINE = /^(\s*)(?:([-*+•◦▪‣–]|\d{1,3}[.)])\s+)?(.*?)\s*$/;

interface Line {
  /** Smaller is further out. */
  depth: number;
  text: string;
}

/** The lines with words on them: how far down a heading each is (0 for none), the space before it, whether it has a mark, and its words. */
const readLines = (text: string) =>
  text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const heading = HEADING.exec(line);
      if (heading) return { heading: heading[1]?.length ?? 1, space: 0, marked: false, text: heading[2] ?? "" };
      const [, space = "", mark, words = ""] = LINE.exec(line) ?? [];
      return { heading: 0, space: space.replaceAll("\t", "    ").length, marked: mark !== undefined, text: words };
    })
    .filter((line) => line.text !== "");

/** How far in each line is: headings first, then lines without a mark, then the list items by their space. */
function linesOf(text: string): Line[] {
  // An item is further in than a plain line at the same space, and everything is further in than a heading.
  return readLines(text).map((line) => ({ depth: line.heading > 0 ? line.heading : 10 + line.space * 2 + (line.marked ? 1 : 0), text: line.text }));
}

/**
 * Whether lines pasted in a title that has words on it are a list: a heading, or a line under the first that has a mark or is further in
 * than the one above it. Without any of these they are one heading that was broken in two where it was copied from (a page of a PDF).
 */
export function isList(text: string): boolean {
  const read = readLines(text);
  return read.some((line, i) => line.heading > 0 || (i > 0 && (line.marked || line.space >= (read[i - 1]?.space ?? 0) + 2)));
}

/** The slides a pasted list makes; none when it is a single line, which is words for the title. */
export function slidesOfList(text: string): PastedSlide[] {
  const lines = linesOf(text);
  if (lines.length < 2) return [];
  const top = Math.min(...lines.map((line) => line.depth));
  const slides: PastedSlide[] = [];
  let open: number[] = [];
  for (const line of lines) {
    const slide = slides[slides.length - 1];
    if (line.depth === top || !slide) {
      slides.push({ title: line.text, points: [] });
      open = [];
      continue;
    }
    // One level in for each line above it that it is under.
    open = open.filter((depth) => depth < line.depth);
    slide.points.push({ level: Math.min(open.length, 4), text: line.text });
    open.push(line.depth);
  }
  return slides;
}

const markdownOf = (points: PastedSlide["points"]): string => points.map(({ level, text }) => `${"  ".repeat(level)}- ${text}`).join("\n");

/**
 * Makes the slides after `slide`, in one step of undo. The first goes on `slide` itself when nothing is written on it. Answers the ids of the
 * slides the list is on, in order.
 */
export function pasteSlides(session: EditorSession, slide: string, pasted: readonly PastedSlide[]): string[] {
  const found = session.state.deck.slides.find((s) => s.id === slide);
  const layout = textLayoutOf(session.state.deck);
  const [first] = pasted;
  if (!found || !layout || !first) return [];
  const title = titleElement(found);
  const body = bodyElement(found);
  const isEmpty = (text: typeof title) => !text || text.text.paragraphs.every((paragraph) => paragraph.runs.every((run) => run.t === ""));
  const unwritten = isEmpty(title) && isEmpty(body) && found.elements.every((element) => element === title || element === body);
  // An opening slide takes a title; its points, if it has any, need the list of another layout.
  const keeps = unwritten && title !== undefined && (first.points.length === 0 || body?.placeholder === "body");

  const operations: Parameters<EditorSession["core"]["applyBatch"]>[0] = [];
  if (keeps) {
    operations.push(["set_text", { slide, id: title.id, markdown: guardStart(first.title) }]);
    if (body && first.points.length > 0) operations.push(["set_text", { slide, id: body.id, markdown: markdownOf(first.points) }]);
  }
  // Each is put right after `slide`, so the last is made first.
  const added = keeps ? pasted.slice(1) : pasted;
  for (const { title: words, points } of [...added].reverse()) {
    operations.push(["add_slide", { layout, after: slide, content: { title: guardStart(words), ...(points.length > 0 ? { body: markdownOf(points) } : {}) } }]);
  }
  if (unwritten && !keeps) operations.push(["delete_slides", { ids: [slide] }]);
  const done = session.run(() => session.core.applyBatch(operations));
  if (!done) return [];
  const ids = done.flatMap((applied, i) => (operations[i]?.[0] === "add_slide" ? [(applied.output as { slide: string }).slide] : [])).reverse();
  return keeps ? [slide, ...ids] : ids;
}
