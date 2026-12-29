// How a project stands, for the browser preview: the line under "Updates" on
// its page, read and added by the core's rules (kasten-core standing.rs; the
// cases in fixtures/projects/standing.json hold both). Pure.

import { isRealDay } from "../../../lib/due";
import type { ProjectStanding, StandingInput } from "../../../lib/vault/project-types";
import { fenceAfter, type Fence } from "../links";

export const STATES = ["On track", "At risk", "Stuck"] as const;
/** The longest sentence, in characters. */
export const MAX_SENTENCE = 300;

/** The health property a state is kept as. */
export const healthFor = (state: StandingInput["state"]) => (state === "Stuck" ? "Blocked" : state);

/** `text` on one line, without characters nobody sees. The two joiners stay: they hold an emoji, or a word of some languages, together. */
export const oneLine = (text: string) =>
  text
    .replace(/\p{Cf}/gu, (c) => (c === "\u200c" || c === "\u200d" ? c : ""))
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();

/** What was said, with its state as spelled above and its text on one line without characters nobody sees. */
export function checkStanding(input: { state: string; text: string }): StandingInput {
  const state = STATES.find((s) => s.toLowerCase() === input.state.trim().toLowerCase());
  if (!state) throw new Error(`How a project stands is one of: ${STATES.join(", ")}, not “${input.state.trim()}”`);
  const text = oneLine(input.text);
  if (!text) throw new Error("Say in one sentence how the project stands");
  if ([...text].length > MAX_SENTENCE) throw new Error(`That is too long: one sentence of at most ${MAX_SENTENCE} characters`);
  return { state, text };
}

/** The words of a list item that is not inside another one. */
const item = (line: string) => /^ ?[-*+] (.*)$/s.exec(line)?.[1]?.trim() ?? null;

/** The day `text` starts with, and what follows it. */
function dayFirst(text: string): { day: string; rest: string } | null {
  const found = /^(\d{4}-\d\d-\d\d)(?=[ \t:]|$)\s*:?(.*)$/s.exec(text);
  return found && isRealDay(found[1]!) ? { day: found[1]!, rest: found[2]!.trim() } : null;
}

/** What a line says as an update: a list item that is no to-do, or a line that starts with a day. */
function update(line: string): string | null {
  const words = item(line);
  if (words !== null) return words && !/^\[[ xX]\]/.test(words) ? words : null;
  return dayFirst(line) ? line.trim() : null;
}

function heading(line: string): { level: number; words: string } | null {
  const found = /^ {0,3}(#{1,6})(?:[ \t](.*))?$/s.exec(line);
  if (!found) return null;
  const words = (found[2] ?? "").trim().replace(/#+$/, "").replace(/^[ \t*_:]+|[ \t*_:]+$/g, "");
  return { level: found[1]!.length, words };
}

interface Section {
  /** Where the text under the heading starts. */
  start: number | null;
  /** The updates: what each says, where its line starts, and whether it comes before any smaller heading. */
  lines: { text: string; at: number; above: boolean }[];
  /** A code block is still open where the page ends. */
  openFence: boolean;
}

/** The first section called "Updates". Code blocks hold no headings and no updates. */
function section(body: string): Section {
  const out: Section = { start: null, lines: [], openFence: false };
  let fence: Fence | null = null;
  let level = 0;
  let above = true;
  let ended = false;
  let at = 0;
  for (const raw of body.match(/[^\n]*\n|[^\n]+$/g) ?? []) {
    const line = raw.replace(/[\r\n]+$/, "");
    const open = fence !== null;
    const [after, marker] = fenceAfter(fence, line);
    fence = after;
    const here = at;
    at += raw.length;
    if (open || marker || ended) continue;
    const head = heading(line);
    if (head) {
      if (out.start === null) {
        if (head.words.toLowerCase() !== "updates") continue;
        out.start = at;
        level = head.level;
      } else if (head.level <= level) ended = true;
      else above = false;
      continue;
    }
    const text = out.start === null ? null : update(line);
    if (text !== null) out.lines.push({ text, at: here, above });
  }
  return { ...out, openFence: fence !== null };
}

function read(line: string): ProjectStanding {
  const dated = dayFirst(line);
  const rest = dated ? dated.rest : line;
  const said = /^(on track|at risk|stuck)\s*(?::(.*))?$/is.exec(rest);
  const state = said ? STATES.find((s) => s.toLowerCase() === said[1]!.toLowerCase())! : null;
  return { state, text: said ? (said[2] ?? "").trim() : rest, day: dated?.day ?? null };
}

/** The newest update on a page: the latest day, the first line of that day; a line with no day only when none has one. */
export function newestStanding(body: string): ProjectStanding | null {
  let best: ProjectStanding | null = null;
  for (const { text } of section(body).lines) {
    const found = read(text);
    if (!best || (found.day ?? "") > (best.day ?? "")) best = found;
  }
  return best;
}

/** `body` with a line for `input` as the newest under "Updates", the heading made at the end when there is none. */
export function addStanding(body: string, input: StandingInput, day: string, eol: string): string {
  const line = `- ${day} ${input.state}: ${input.text}${eol}`;
  const lineEnd = (text: string) => (text === "" || text.endsWith("\n") ? "" : eol);
  const { start, lines, openFence } = section(body);
  if (start === null) {
    if (openFence) throw new Error("A code block on this page is never closed, so nothing can be added after it. Close it first");
    const gap = body.trim() === "" || /\n[ \t]*\r?\n$/.test(body) ? "" : eol;
    return `${body}${lineEnd(body)}${gap}## Updates${eol}${eol}${line}`;
  }
  // Before the newest line there is; else right under the heading.
  const first = lines.find((l) => l.above);
  if (first) {
    const rest = body.slice(first.at);
    const gap = item(rest.split(/\r?\n/, 1)[0]!) === null ? eol : "";
    return `${body.slice(0, first.at)}${line}${gap}${rest}`;
  }
  const blank = /^[ \t]*\r?\n/.exec(body.slice(start))?.[0].length ?? 0;
  const before = body.slice(0, start + blank);
  const rest = body.slice(start + blank);
  const next = rest.split("\n", 1)[0]!.trim();
  return `${before}${lineEnd(before)}${blank === 0 ? eol : ""}${line}${next ? eol : ""}${rest}`;
}
