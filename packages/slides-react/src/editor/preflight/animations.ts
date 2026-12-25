// The animations of a deck, looked over before a talk: a program this computer has not met waits for a click on Play in front of everybody,
// a file that cannot be read or a program with a mistake shows its picture only, steps that the file no longer has are clicks that do
// nothing, and a picture without words says nothing to somebody who cannot see it. The quick look asks the host only whether it knows the
// programs. Trying them out takes seconds each, so that is done one at a time while somebody looks at the panel, and only with programs
// that may run by themselves. A deck without animations loads nothing of this but these few lines.

import type { Deck, Element } from "@kasten-slides/wasm";
import type { AnimationFile, CheckResult } from "@kasten-slides/animation";

import { replacementsOn, undecided } from "../../animation/undecided.ts";
import { ANIMATION_KEY, type Picture, animationOf, animationsIn, clickSteps } from "../../animation/use.ts";
import type { AnimationHost, OpenedAnimation } from "../animation-host.ts";
import type { SlidesHost } from "../host.ts";
import type { EditorSession } from "../session/session.ts";
import type { PreflightIssue } from "./types.ts";

/** An animation on a slide of the talk. */
export interface AnimationPlace {
  slide: string;
  element: Picture;
}

/** Every animation the talk shows: not one that waits for a decision, whose original is shown. */
export const placesOf = (deck: Deck): AnimationPlace[] => deck.slides.flatMap((slide) => animationsIn(undecided(slide).elements).map((element) => ({ slide: slide.id, element })));

const nameOf = (path: string): string => (path.split(/[\\/]/).pop() ?? path).replace(/\.animation\.svg$/i, "");
const issueAt = ({ slide, element }: AnimationPlace, rule: string, severity: PreflightIssue["severity"], message: string, hint: string): PreflightIssue => ({ id: `${rule}|${slide}|${element.id}|${element.src}`, severity, rule, slide, element: element.id, file: element.src, message, hint });

/** The clicks an element should have when the file's steps are not the ones it was put on the slide with; null when they still fit. */
export function newSteps(element: Picture, steps: readonly { auto?: boolean }[] | undefined): number[] | null {
  const own = animationOf(element).steps;
  // One that plays through by itself asks for no step by its number.
  if (own.length === 0 || steps === undefined) return null;
  const now = clickSteps(steps);
  const last = Math.max(...own);
  // A step left out in the middle was somebody's choice; one after the last is new.
  return own.some((step) => step >= steps.length) || now.some((step) => step > last) ? now : null;
}

/** Whether the picture itself says something to somebody who cannot see it. */
const hasWords = (element: Element, file: AnimationFile): boolean => Boolean(element.alt?.trim() || file.settings.description?.trim());

function lookInto(place: AnimationPlace, file: AnimationFile): PreflightIssue[] {
  const { element } = place;
  const name = file.settings.title.trim();
  const found: PreflightIssue[] = [];
  if (newSteps(element, file.settings.steps)) found.push(issueAt(place, "animation-steps", "warning", `The steps of the animation “${name}” have changed since it was put here.`, "Take the new steps, or a click shows nothing new or a step is left out."));
  if (!hasWords(element, file)) found.push(issueAt(place, "animation-words", "warning", `The animation “${name}” has no description.`, "Say in a sentence what it shows, for people who cannot see it."));
  return found;
}

/**
 * What can be said without running anything. `whole` reads into the files as well (their steps and descriptions); without it only the host is
 * asked, as when a show has just started. `gone` are the files that are known to be missing, which is said already.
 */
export async function animationIssues(host: SlidesHost, deck: Deck, { whole = false, gone = new Set<string>() }: { whole?: boolean; gone?: ReadonlySet<string> } = {}): Promise<PreflightIssue[]> {
  const issues: PreflightIssue[] = [];
  if (whole) {
    for (const slide of deck.slides) {
      for (const { animation } of replacementsOn(slide)) issues.push(issueAt({ slide: slide.id, element: animation }, "animation-undecided", "warning", "A new animation waits here for you to keep it.", "The talk shows the original until then."));
    }
  }
  const { animations } = host;
  const places = placesOf(deck).filter(({ element }) => !gone.has(element.src));
  if (!animations || places.length === 0) return issues;
  const files = [...new Set(places.map(({ element }) => element.src))];
  const opened = new Map(await Promise.all(files.map(async (path) => [path, await animations.open(path).catch(() => null)] as const)));
  const read = whole ? (await import("@kasten-slides/animation/file")).readAnimation : null;
  for (const place of places) {
    const { element } = place;
    const file = opened.get(element.src);
    if (!file) {
      issues.push(issueAt(place, "animation-unread", "error", `The animation “${nameOf(element.src)}” cannot be opened.`, "Choose another, or delete it: the slide shows its picture at best."));
      continue;
    }
    if (!file.known && animationOf(element).start !== "never") issues.push(issueAt(place, "animation-unknown", "warning", `The animation “${nameOf(element.src)}” has not been played on this computer yet.`, "In the talk it would wait for a click on Play."));
    if (!read) continue;
    try {
      issues.push(...lookInto(place, read(file.text)));
    } catch (error) {
      issues.push(issueAt(place, "animation-unread", "error", `The animation “${nameOf(element.src)}” cannot be read.`, error instanceof Error ? error.message : "Its file is damaged."));
    }
  }
  return issues;
}

/** Gives the element the clicks its file asks for now: one step of undo, and the slide gets as many clicks as that needs. */
export async function takeNewSteps(session: EditorSession, issue: Pick<PreflightIssue, "slide" | "element">): Promise<boolean> {
  const place = placesOf(session.deck).find(({ slide, element }) => slide === issue.slide && element.id === issue.element);
  const opened = place && (await session.host.animations?.open(place.element.src).catch(() => null));
  if (!place || !opened) return false;
  const { readAnimation } = await import("@kasten-slides/animation/file");
  const steps = newSteps(place.element, readAnimation(opened.text).settings.steps);
  if (!steps) return true;
  return session.run(() => session.core.apply("patch_elements", { slide: place.slide, patches: [{ id: place.element.id, patch: { [ANIMATION_KEY]: { steps: steps.length > 0 ? steps : null } } }] })) !== undefined;
}

// ---- trying them out

/** What came of running a program once: what is wrong with it, or null. */
type Tried = string | null;
export type Check = (file: AnimationFile, options: { inputs?: Record<string, unknown>; signal?: AbortSignal }) => Promise<Pick<CheckResult, "error">>;

/** The last result for each file with the values a slide gives it, for as long as the text and the inputs stay the same. */
const results = new Map<string, { of: string; tried: Tried }>();
const MOST_RESULTS = 200;

/** Forgets what is known, for a test. */
export const forgetResults = (): void => results.clear();

/** A slide's own values for the inputs, as the program is given them. */
function valuesFor(file: AnimationFile, opened: OpenedAnimation, element: Picture): Record<string, unknown> {
  const own = Object.fromEntries(
    (file.settings.inputs ?? []).flatMap(({ name, kind }) => {
      const value = animationOf(element).values[name] ?? opened.inputs[name];
      return value === undefined ? [] : [[name, kind === "number" ? Number(value) || 0 : value]];
    }),
  );
  return own;
}

export interface Trying {
  done: number;
  total: number;
}

/**
 * Runs every animation of the talk that may start by itself once, out of sight, one at a time, and says which have a mistake. A program
 * nobody has played is left alone. `onFound` is given each as it is found. Ends without a word when `signal` is aborted.
 */
export async function tryAnimations(host: AnimationHost, deck: Deck, { signal, onStep, onFound, check }: { signal: AbortSignal; onStep?: (now: Trying) => void; onFound(issues: PreflightIssue[]): void; check?: Check }): Promise<void> {
  const groups = new Map<string, AnimationPlace[]>();
  for (const place of placesOf(deck)) {
    const key = `${place.element.src}\n${JSON.stringify(Object.entries(animationOf(place.element).values).sort())}`;
    groups.set(key, [...(groups.get(key) ?? []), place]);
  }
  const total = groups.size;
  let done = 0;
  for (const [key, places] of groups) {
    if (signal.aborted) return;
    onStep?.({ done, total });
    const first = places[0] as AnimationPlace;
    try {
      const tried = await tryOne(host, key, first.element, signal, check);
      if (signal.aborted) return;
      if (tried) onFound(places.map((place) => issueAt(place, "animation-error", "error", `The animation “${nameOf(place.element.src)}” does not run.`, tried)));
    } catch {
      // Stopped, or a file that cannot be opened, which the list says already.
      if (signal.aborted) return;
    }
    onStep?.({ done: ++done, total });
  }
}

async function tryOne(host: AnimationHost, key: string, element: Picture, signal: AbortSignal, check?: Check): Promise<Tried> {
  const opened = await host.open(element.src);
  if (!opened.known || signal.aborted) return null;
  const of = JSON.stringify([opened.text, opened.inputs]);
  const kept = results.get(key);
  if (kept?.of === of) return kept.tried;
  const { readAnimation } = await import("@kasten-slides/animation/file");
  const file = readAnimation(opened.text);
  const run: Check = check ?? (await import("@kasten-slides/animation")).checkAnimation;
  const { error } = await run(file, { inputs: valuesFor(file, opened, element), signal });
  if (signal.aborted) return null;
  const tried = error ? `${error.message}${error.line === null ? "" : ` (line ${error.line})`}` : null;
  if (results.size >= MOST_RESULTS) results.delete(results.keys().next().value as string);
  results.set(key, { of, tried });
  return tried;
}
