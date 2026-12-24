// What is wrong with a deck that is being shown, in words for the person showing it: a picture that is gone, a link to a page that is
// gone. It never holds up the show: the talk starts, and this is said where the audience does not look.

import type { Deck } from "@kasten-slides/wasm";

import type { PreflightIssue } from "../editor/preflight/types.ts";
import { planOf } from "./plan.ts";

/** "slide 3", or "slides 3, 5 and 8". */
function slidesIn(numbers: readonly number[]): string {
  const [last, ...before] = [...new Set(numbers)].sort((a, b) => b - a);
  return before.length === 0 ? `slide ${last}` : `slides ${before.reverse().join(", ")} and ${last}`;
}

/**
 * What a check found, in a sentence or two; null when there is nothing the audience would meet. Only the slides this show has count: a
 * hidden slide, or one a custom show leaves out, is nobody's trouble now. Nor is a page that an element was once made from (the element
 * keeps what the page said), or the still of a page or a video that is shown live.
 */
export function troubleWords(issues: readonly PreflightIssue[], deck: Deck): string | null {
  const { numbers } = planOf(deck);
  const on = (found: readonly PreflightIssue[]): number[] => found.flatMap((issue) => (issue.slide !== null && numbers.has(issue.slide) ? [numbers.get(issue.slide)!] : []));
  const pictures = on(issues.filter((issue) => issue.rule === "missing-image" && issue.about !== "still"));
  const links = on(issues.filter((issue) => issue.about === "link"));
  const lines: string[] = [];
  if (pictures.length > 0) lines.push(pictures.length === 1 ? `A picture is missing on ${slidesIn(pictures)}.` : `${pictures.length} pictures are missing on ${slidesIn(pictures)}.`);
  if (links.length > 0) lines.push(links.length === 1 ? `A link on ${slidesIn(links)} goes to a page that is gone.` : `${links.length} links on ${slidesIn(links)} go to pages that are gone.`);
  return lines.length > 0 ? lines.join(" ") : null;
}
