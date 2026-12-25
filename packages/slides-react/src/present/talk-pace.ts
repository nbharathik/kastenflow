// How a talk that is running stands against its time: which part of the whole each slide was given, and from that whether the talk is on
// time, ahead or behind. Each slide's part is what it took in the last rehearsal, or, with none, its share by how much there is to say
// (its notes). Pure: it is told the time, and it only says; nothing here moves a talk on.

import type { Deck, Slide } from "@kasten-slides/wasm";

import { type Plan, planOf } from "./plan.ts";
import type { RehearsalRecord } from "./rehearsal.ts";
import { STEADY_WPM, weightOf, wordsIn } from "./rehearsal-pace.ts";

/** The time each slide has, from the start of the talk, in milliseconds. */
export interface TalkPlan {
  totalMs: number;
  parts: ReadonlyMap<string, { start: number; end: number }>;
  /** The parts come from a rehearsal; otherwise from how much there is to say. */
  rehearsed: boolean;
}

/** This far from the plan still counts as on time: nobody is helped by a word that changes at every slide. */
const SLACK_MS = 30_000;

/** The slides a talk goes through by itself; the backup slides under them are not planned for. */
const mainSlides = (plan: Plan): Slide[] => plan.columns.flatMap((column) => column.slides.slice(0, 1));

/**
 * The plan of a talk of `lengthMs`, or, when no length was set, of as long as the last rehearsal took. Null when there is neither: a talk
 * nobody gave a length is never late.
 */
export function talkPlan(plan: Plan, lengthMs: number | null, lastRun?: RehearsalRecord): TalkPlan | null {
  const slides = mainSlides(plan);
  const took = new Map(lastRun?.slides.map((slide) => [slide.id, slide.ms]));
  const timed = slides.filter((slide) => (took.get(slide.id) ?? 0) > 0);
  // A run that stopped after a slide or two says little of the whole talk.
  const rehearsed = timed.length > 0 && timed.length * 2 >= slides.length;
  const totalMs = lengthMs ?? (rehearsed ? (lastRun?.totalMs ?? 0) : 0);
  if (totalMs <= 0 || slides.length === 0) return null;
  // A slide the run did not see gets what its notes are worth, at the run's own speed.
  const speed = rehearsed ? timed.reduce((sum, slide) => sum + (took.get(slide.id) ?? 0), 0) / timed.reduce((sum, slide) => sum + weightOf(slide), 0) : 1;
  const weights = slides.map((slide) => (rehearsed ? took.get(slide.id) || weightOf(slide) * speed : weightOf(slide)));
  const all = weights.reduce((a, b) => a + b, 0);
  const parts = new Map<string, { start: number; end: number }>();
  let at = 0;
  slides.forEach((slide, i) => {
    const end = at + (totalMs * (weights[i] ?? 0)) / all;
    parts.set(slide.id, { start: at, end });
    at = end;
  });
  return { totalMs, parts, rehearsed };
}

export interface PaceNow {
  /** How much of the plan the talk has got through, 0 to 1: the step it is at counts as part of its slide. */
  done: number;
  /** How far off the plan it is, in milliseconds: more than nothing is behind, less is ahead, 0 is on time. */
  offMs: number;
}

/** Where the talk stands at `elapsedMs` on a slide at `step` of `steps`; null on a slide the plan does not know (a backup slide). */
export function paceAt(plan: TalkPlan, slideId: string, step: number, steps: number, elapsedMs: number): PaceNow | null {
  const part = plan.parts.get(slideId);
  if (!part) return null;
  const length = part.end - part.start;
  const start = part.start + (length * step) / (steps + 1);
  const end = part.start + (length * (step + 1)) / (steps + 1);
  const late = elapsedMs - end;
  const early = start - elapsedMs;
  return { done: Math.min(end / plan.totalMs, 1), offMs: late > SLACK_MS ? late : early > SLACK_MS ? -early : 0 };
}

/** The quiet word on the pace. */
export function paceText({ offMs }: PaceNow): string {
  if (offMs === 0) return "On time";
  const minutes = Math.round(Math.abs(offMs) / 60_000);
  const way = offMs > 0 ? "behind" : "ahead";
  return minutes < 1 ? `A little ${way}` : `${minutes} ${minutes === 1 ? "minute" : "minutes"} ${way}`;
}

/** What is left of the talk, or by how much it is over: `12:18 left`, `1:05 over`. */
export function leftText(totalMs: number, elapsedMs: number): string {
  const left = Math.ceil((totalMs - elapsedMs) / 1000);
  const [m, s] = [Math.floor(Math.abs(left) / 60), Math.abs(left) % 60];
  return `${m}:${String(s).padStart(2, "0")} ${left >= 0 ? "left" : "over"}`;
}

/**
 * About how long a deck takes to present, for a line beside its slides: as long as the last rehearsal, or what its notes take to say. Null
 * for a deck that was not rehearsed and has too few notes to go by.
 */
export function aboutHowLong(deck: Deck, lastRun?: RehearsalRecord): { minutes: number; rehearsed: boolean } | null {
  const inMinutes = (ms: number): number => Math.max(1, Math.round(ms / 60_000));
  if (lastRun && lastRun.totalMs >= 30_000) return { minutes: inMinutes(lastRun.totalMs), rehearsed: true };
  const slides = mainSlides(planOf(deck));
  const noted = slides.filter((slide) => wordsIn(slide.notes) > 0).length;
  if (slides.length === 0 || noted * 2 < slides.length) return null;
  const words = slides.reduce((sum, slide) => sum + wordsIn(slide.notes), 0);
  return { minutes: inMinutes((words / STEADY_WPM) * 60_000), rehearsed: false };
}
