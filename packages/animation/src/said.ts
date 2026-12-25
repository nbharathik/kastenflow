// What a frame says, made safe: of the right kind, not too long, and with nothing in it that nobody asked for. The frame runs a program
// that anybody may have written, so nothing is taken as it comes.

import type { AnimationEvent, Answer } from "./player";

export const num = (v: unknown, usual = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : usual);
export const words = (v: unknown, most: number): string => (typeof v === "string" ? v.slice(0, most) : "");
export const list = (v: unknown, most: number): unknown[] => (Array.isArray(v) ? v.slice(0, most) : []);
export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const lineOf = (v: unknown): number | null => (typeof v === "number" && v > 0 && v < 1e6 ? Math.floor(v) : null);

export const warningsOf = (v: unknown): { message: string; line: number | null }[] => list(v, 40).filter(isObject).map((w) => ({ message: words(w.message, 600), line: lineOf(w.line) }));
export const logsOf = (v: unknown): string[] => list(v, 50).map((l) => words(l, 300));

/** An event as another window may be given it: small, and only of plain values. */
export function cleanEvent(v: unknown): AnimationEvent | null {
  if (!isObject(v) || typeof v.on !== "string" || !/^t\d{1,5}$/.test(v.on) || !["set", "click", "hover"].includes(String(v.kind))) return null;
  const plain = (x: unknown): boolean => x === undefined || x === null || typeof x === "boolean" || (typeof x === "number" && Number.isFinite(x)) || (typeof x === "string" && x.length <= 2000);
  if (!plain(v.value) && !(Array.isArray(v.value) && v.value.length <= 8 && v.value.every(plain))) return null;
  return { on: v.on, kind: String(v.kind), ...(v.value !== undefined && { value: v.value }), ...(v.held === true && { held: true }), at: num(v.at) };
}

/** The most a still may hold. */
const STILL = 12_000_000;

/** The answer to a question. */
export function cleanAnswer(data: Record<string, unknown>): Answer {
  const answer: Answer = { step: num(data.step), time: num(data.time) };
  if (typeof data.svg === "string" && data.svg.length <= STILL) Object.assign(answer, { svg: data.svg, plain: data.plain === true });
  if (typeof data.mark === "string") answer.mark = data.mark.slice(0, 40);
  if (typeof data.again === "string") answer.again = data.again.slice(0, 40);
  if (Array.isArray(data.events)) answer.events = data.events.slice(-2000).map(cleanEvent).filter((e): e is AnimationEvent => e !== null);
  if (isObject(data.report)) {
    const box = (v: unknown): [number, number, number, number] => [0, 1, 2, 3].map((i) => num(Array.isArray(v) ? v[i] : 0)) as [number, number, number, number];
    answer.report = {
      seen: num(data.report.seen),
      cost: num(data.report.cost),
      out: list(data.report.out, 20).filter(isObject).map((o) => ({ name: words(o.name, 60), line: lineOf(o.line) })),
      words: list(data.report.words, 400).filter(isObject).map((w) => ({ text: words(w.text, 60), box: box(w.box), size: num(w.size), solid: num(w.solid, 1), lines: num(w.lines, 1), line: lineOf(w.line), weight: num(w.weight, 400), contrast: num(w.contrast, 21), ...(isObject(w.under) && { under: { by: words(w.under.by, 80), line: lineOf(w.under.line), struck: w.under.struck === true } }) })),
    };
  }
  return answer;
}
