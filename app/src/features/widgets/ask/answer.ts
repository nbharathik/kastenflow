// What a model's answer comes to: a widget that can be drawn, a wish that
// needs code, or text nobody can read as a widget. Only the first is ever
// handed on, and only after the strict reader took it.

import { read } from "../model/read";
import { repair } from "../model/repair";
import { isKnown } from "../model/table";

export type Outcome =
  /** `cut`: the answer has no clear end, so its last lines may be missing. */
  | { kind: "widget"; source: string; cut: boolean }
  /** `why` is the model's reason, which may be empty. */
  | { kind: "code"; why: string }
  | { kind: "unread"; text: string; problems: string[] }
  /** Stopped before there was anything to draw. */
  | { kind: "nothing" };

const NEEDS_CODE = /^[\s`*>-]*needs code\b[\s*]*:?[\s*]*([^\n`]*)/i;
/** The most of a failed answer that goes back to the model. */
const SENT_BACK = 12_000;

/** Why `source` cannot be put in a page; empty when it can. */
export function refusals(source: string): string[] {
  const { part, problems } = read(source);
  const refused = problems.filter((p) => p.level === "refuse").map((p) => p.text);
  if (refused.length > 0) return refused;
  if (!part) return ["There is no part in it that can be drawn"];
  return isKnown(part.kind) ? [] : [`There is no part called “${part.kind}”`];
}

/** Reads a whole answer; `partial` for one that was stopped, whose last line may be half a line. */
export function outcomeOf(answer: string, partial = false): Outcome {
  const code = NEEDS_CODE.exec(answer);
  if (code) return { kind: "code", why: code[1]!.trim() };
  const repaired = repair(answer, partial ? { partial } : undefined);
  const problems = repaired ? refusals(repaired.source) : ["No block was found in the answer"];
  if (repaired && problems.length === 0) return { kind: "widget", source: repaired.source, cut: !partial && open(answer) };
  return partial ? { kind: "nothing" } : { kind: "unread", text: answer.trim(), problems };
}

/** Whether the last fence of an answer was never closed. */
const open = (answer: string): boolean => (answer.match(/^\s*(?:`{3,}|~{3,})/gm) ?? []).length % 2 === 1;

/** What of a half-written answer can be drawn already; null while nothing can. */
export function growing(answer: string): string | null {
  if (!answer || NEEDS_CODE.test(answer)) return null;
  const source = repair(answer, { partial: true })?.source;
  return source && refusals(source).length === 0 ? source : null;
}

/** The wish for another try after an answer that could not be read: what was asked, and what was wrong. */
export const askAgain = (wish: string, problems: readonly string[]): string =>
  `${wish}\n\nYour last answer, given here as the block to change, could not be read:\n${problems.slice(0, 8).map((p) => `- ${p}`).join("\n")}\nAnswer with one whole widget block that is right.`;

export const sentBack = (text: string): string => text.slice(0, SENT_BACK);
