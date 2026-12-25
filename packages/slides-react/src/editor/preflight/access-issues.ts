// What the accessibility check finds, for the check before a talk: one line for each kind of problem, naming its slides. Show goes to the first.

import type { Deck, Issue } from "@kasten-slides/wasm";

import { type AccessRule, checkAccess } from "../access/check.ts";
import type { PreflightIssue } from "./types.ts";

/** How many slides a line names before it only counts them. */
const NAMED = 5;

const SAYS: Record<AccessRule, { what: string; hint: string }> = {
  "slide-title": { what: "no title", hint: "A title is what a screen reader calls the slide, and what the outline and the list of slides show. It can be hidden from the slide." },
  "missing-alt": { what: "a picture without a description", hint: "Write what it shows in Format, under Alt text, or mark it as decoration." },
  contrast: { what: "text that is hard to read on its background", hint: "A pale projector makes it harder still. Choose a darker or a lighter colour." },
  "table-header": { what: "a table without a header row", hint: "Make its first row a header, so that a screen reader says what each column holds." },
  "video-captions": { what: "a video without captions", hint: "Add a captions file (.vtt) for people who cannot hear it." },
};

const listOf = (numbers: readonly number[]): string => (numbers.length === 1 ? `${numbers[0]}` : `${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`);

export function accessIssues(deck: Deck, lint: ReadonlyMap<string, readonly Issue[]>): PreflightIssue[] {
  const hidden = new Set(deck.slides.filter((slide) => slide.hidden).map((slide) => slide.id));
  const problems = checkAccess(deck, lint).filter((problem) => !hidden.has(problem.slide));
  return (Object.keys(SAYS) as AccessRule[]).flatMap((rule) => {
    const mine = problems.filter((problem) => problem.rule === rule);
    const [first] = mine;
    if (!first) return [];
    const numbers = [...new Set(mine.map((problem) => problem.number))];
    const who = numbers.length > NAMED ? `${numbers.length} slides have` : numbers.length === 1 ? `Slide ${numbers[0]} has` : `Slides ${listOf(numbers)} have`;
    return [{ id: `access|${rule}`, severity: "warning" as const, rule, slide: first.slide, element: first.element ?? null, message: `${who} ${SAYS[rule].what}.`, hint: SAYS[rule].hint }];
  });
}
