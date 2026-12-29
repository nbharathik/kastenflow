// What a person types into Search: words, and the filters the desktop app
// knows (`#tag`, `tag:trip`, `project:thesis`, `type:journal`). And the
// piece of a note that shows why it was found.

import type { NoteInfo } from "../core/note";
import { fold, wordsOf } from "./words";

export interface Query {
  words: string;
  tags: string[];
  projects: string[];
  types: string[];
}

export function parseQuery(text: string): Query {
  const out: Query = { words: "", tags: [], projects: [], types: [] };
  const rest: string[] = [];
  for (const [part] of text.matchAll(/(?:tag|project|type):"[^"]*"|\S+/gi)) {
    const filter = /^(tag|project|type):"?([^"]+)"?$/i.exec(part);
    if (/^#[^\s#]+$/.test(part)) out.tags.push(fold(part.slice(1)));
    else if (filter) out[({ tag: "tags", project: "projects", type: "types" } as const)[filter[1]!.toLowerCase() as "tag"]].push(fold(filter[2]!));
    else rest.push(part);
  }
  out.words = rest.join(" ");
  return out;
}

export const hasFilters = (query: Query): boolean => query.tags.length + query.projects.length + query.types.length > 0;

export function matches(query: Query, note: NoteInfo, projectTitle: (project: string) => string): boolean {
  const tags = note.tags.map(fold);
  return (
    query.tags.every((tag) => tags.includes(tag) || tags.some((own) => own.startsWith(`${tag}/`))) &&
    query.projects.every((project) => fold(note.project) === project || (note.project !== "" && fold(projectTitle(note.project)).startsWith(project))) &&
    query.types.every((type) => note.kind === type || (type === "note" && note.kind === "card"))
  );
}

/** How much a title counts beyond its words: being just what was asked, or starting with it. */
export function titleBonus(title: string, words: string): number {
  const asked = fold(words).trim();
  const own = fold(title).trim();
  if (!asked) return 0;
  return own === asked ? 200 : own.startsWith(asked) ? 60 : ` ${own}`.includes(` ${asked}`) ? 25 : 0;
}

export interface Piece {
  text: string;
  found: boolean;
}

const AROUND = 60;
const LENGTH = 160;

/** The first place in `text` that holds a word of the query, with the words marked. */
export function snippet(text: string, query: string): Piece[] {
  const words = [...new Set(wordsOf(query))];
  const flat = text.replace(/\s+/g, " ").trim();
  if (words.length === 0) return flat ? [{ text: flat.slice(0, LENGTH), found: false }] : [];
  const spans = found(flat, words);
  const first = spans.length === 0 ? 0 : best(spans);
  let from = Math.max(0, first - AROUND);
  if (from > 0) from = flat.indexOf(" ", from) + 1 || from;
  const to = Math.min(flat.length, from + LENGTH);
  const out: Piece[] = [];
  let at = from;
  for (const [start, end] of spans) {
    if (start < at || end > to) continue;
    if (start > at) out.push({ text: flat.slice(at, start), found: false });
    out.push({ text: flat.slice(start, end), found: true });
    at = end;
  }
  if (at < to) out.push({ text: flat.slice(at, to), found: false });
  if (from > 0 && out[0]) out[0] = { ...out[0], text: `…${out[0].text}` };
  if (to < flat.length && out.length > 0) out[out.length - 1]!.text += "…";
  return out;
}

/** The words of `text` that start with an asked one, by place. */
function found(text: string, words: string[]): [number, number][] {
  const out: [number, number][] = [];
  for (const piece of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    const own = fold(piece[0]);
    for (const word of words) {
      const at = own.startsWith(word) ? 0 : /[^\u0000-\u2e7f]/.test(word) ? own.indexOf(word) : -1; // eslint-disable-line no-control-regex -- a script without spaces
      if (at < 0) continue;
      out.push([piece.index + at, piece.index + Math.min(piece[0].length, at + word.length)]);
      break;
    }
    if (out.length > 200) break;
  }
  return out;
}

/** The start of the stretch that holds the most found words. */
function best(spans: [number, number][]): number {
  let most = 0;
  let place = spans[0]![0];
  for (let i = 0; i < spans.length; i++) {
    let n = 0;
    while (i + n < spans.length && spans[i + n]![0] < spans[i]![0] + LENGTH - AROUND) n++;
    if (n > most) [most, place] = [n, spans[i]![0]];
  }
  return place;
}
