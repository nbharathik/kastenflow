// What a note's text holds for the rest of the vault: its links, headings,
// to-dos and first words. Read line by line, as the desktop app does, so that
// ten thousand notes can be read on a phone.

import { isDay, timeAfter } from "./dates";
import { captioned, inlineText, readable } from "./readable";

export interface NoteLink {
  /** A title or a path, without heading and alias. */
  target: string;
  /** The line it stands on, as a reader sees it. */
  context: string;
}

export interface NoteTask {
  done: boolean;
  text: string;
  /** The line of the body it stands on, from 0. */
  line: number;
  due?: string;
  at?: string;
}

export interface Extract {
  links: NoteLink[];
  headings: string[];
  tasks: NoteTask[];
  excerpt: string;
}

const EXCERPT = 220;
/** A line longer than this is one no list shows; its start says enough. */
const LINE = 4000;

export function extract(body: string, title: string): Extract {
  const out: Extract = { links: [], headings: [], tasks: [], excerpt: "" };
  let repeat = title.trim();
  let fence: string | null = null;
  let maths = false;
  let excerpt = "";
  let number = -1;
  for (const raw of body.split("\n")) {
    number++;
    const line = raw.endsWith("\r") ? raw.slice(0, -1) : raw;
    const marker = fenceMarker(line);
    if (marker !== null) {
      if (fence === null) fence = marker;
      else if (marker.startsWith(fence) && line.trim() === marker) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const linked = line.includes("[[");
    const boxed = line.includes("] ") || line.endsWith("]");
    const codeless = (linked || boxed) && line.includes("`") ? withoutCode(line) : line;
    if (linked) {
      const refs = wikiRefs(codeless);
      if (refs.length > 0) {
        const context = readable(line.slice(0, 800)).slice(0, 200);
        for (const ref of refs) out.links.push({ target: ref.target, context });
      }
    }
    const heading = /^ {0,3}#{1,6}(?:[ \t]+(.*))?$/.exec(line);
    if (heading) {
      const text = inlineText((heading[1] ?? "").slice(0, LINE).trim().replace(/#+$/, "").trim());
      if (text) out.headings.push(text);
    }
    if (boxed) {
      const task = taskOf(codeless.slice(0, LINE), number);
      if (task) out.tasks.push(task);
    }
    const trimmed = line.trim();
    const inMaths = maths || trimmed.startsWith("$$");
    if (trimmed === "$$") maths = !maths;
    else if (trimmed.startsWith("$$") && !(trimmed.length > 2 && trimmed.endsWith("$$"))) maths = true;
    else if (maths && trimmed.endsWith("$$")) maths = false;
    if (inMaths || !trimmed || trimmed.startsWith("|") || excerpt.length >= EXCERPT || isTagsOnly(trimmed)) continue;
    const text = readable(captioned(line.slice(0, 4 * EXCERPT)));
    if (!text) continue;
    const first = repeat;
    repeat = "";
    if (first && first === text) continue;
    excerpt += excerpt ? ` ${text}` : text;
  }
  out.excerpt = shorten(excerpt, EXCERPT);
  return out;
}

const isTagsOnly = (line: string) => line.startsWith("<") && line.endsWith(">") && !line.includes("</u>") && !line.includes("</span>");

export function shorten(text: string, most: number): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most);
  const space = cut.lastIndexOf(" ");
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

function fenceMarker(line: string): string | null {
  const match = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
  return match && !(match[1]!.startsWith("`") && match[2]!.includes("`")) ? match[1]! : null;
}

/** `line` with its code blanked out, in place. */
function withoutCode(line: string): string {
  return line
    .split("`")
    .map((part, i) => (i % 2 ? " ".repeat(part.length) : part))
    .join(" ");
}

/** The `[[links]]` in a line, with where each ends. `\[[` is text. */
export function wikiRefs(line: string): { target: string; end: number }[] {
  const out: { target: string; end: number }[] = [];
  for (let at = line.indexOf("[["); at >= 0; ) {
    const close = line.indexOf("]]", at + 2);
    if (close < 0) break;
    const inner = line.slice(at + 2, close);
    const target = inner.split("|")[0]!.split("#")[0]!.trim();
    if (line[at - 1] !== "\\" && target && !inner.includes("[")) out.push({ target, end: close + 2 });
    at = line.indexOf("[[", close + 2);
  }
  return out;
}

function taskOf(line: string, number: number): NoteTask | null {
  const match = /^\s*(?:[-*+]|\d+[.)]) +\[([ xX])\](.*)$/.exec(line);
  if (!match) return null;
  const text = match[2]!.trim();
  return { done: match[1] !== " ", text: readable(text), line: number, ...dueOf(text) };
}

/** The day a to-do is due: a `[[day]]`, else `@day`, else `📅 day`. */
export function dueOf(text: string): { due?: string; at?: string } {
  for (const ref of wikiRefs(text)) if (isDay(ref.target)) return due(ref.target, timeAfter(text.slice(ref.end)));
  for (const match of text.matchAll(/@(\d{4}-\d{2}-\d{2})/g)) if (isDay(match[1]!)) return due(match[1]!, timeAfter(text.slice(match.index + 11)));
  for (const match of text.matchAll(/📅 ?(\d{4}-\d{2}-\d{2})/gu)) if (isDay(match[1]!)) return due(match[1]!);
  return {};
}

const due = (day: string, at?: string) => ({ due: day, ...(at ? { at } : {}) });
