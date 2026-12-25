// Putting a finding right without a person's hand: larger text where it still fits, the nearest theme colour that can be read, text made to
// fit its box, and empty boxes taken away. A fix is tried on a copy of the slide first and offered only when what it is for is gone
// there, nothing else became wrong, and every word is still on the slide.

import type { Deck, Element, Issue, Paragraph, Run, Slide, Text } from "@kasten-slides/wasm";

import { shrinkSteps } from "../../text/fit.ts";
import { resolveStyle, textStyleOf } from "../../text/text-style.ts";
import { COLOR_TOKENS, hexOf, placeholderOf } from "../../theme/index.ts";
import { hexToRgb } from "../ui/color-math.ts";
import type { Finding, Kind } from "./kinds.ts";
import { type Operations, withScratch } from "./scratch.ts";

/** The least sizes lint asks for on a slide 960 units wide: words, and citations. */
const BODY_POINTS = 14;
const CITATION_POINTS = 8;

/** The kinds that have a fix of this sort. */
export const FIXABLE: ReadonlySet<Kind> = new Set<Kind>(["small-text", "contrast", "overflow", "empty-slot"]);

/** Text with its place: the box that holds it and the text style that box is set in. */
interface Piece {
  id: string;
  text: Text;
  base: string;
}

function pieceOf(deck: Deck, slide: Slide, element: Element): Piece | null {
  if (element.locked || (element.type !== "text" && element.type !== "shape") || !element.text) return null;
  return { id: element.id, text: element.text, base: placeholderOf(deck.theme, slide.layout, element)?.style ?? "body" };
}

const mapRuns = (text: Text, change: (run: Run, paragraph: Paragraph) => Run): Text => ({ ...text, paragraphs: text.paragraphs.map((paragraph) => ({ ...paragraph, runs: paragraph.runs.map((run) => change(run, paragraph)) })) });
const isShown = (run: Run): boolean => run.t.trim() !== "" || Boolean(run.field);
const setText = (slide: Slide, piece: Piece, text: Text): Operations => [["set_rich_text", { slide: slide.id, id: piece.id, text }]];

/** The size a run may not be under. A narrower slide than usual sets smaller type, so its floors are lower in proportion. */
function floorOf(deck: Deck, piece: Piece, paragraph: Paragraph): number {
  const points = (paragraph.style || piece.base) === "citation" ? CITATION_POINTS : BODY_POINTS;
  return points * Math.min(Math.max(deck.size.w / 960, 0.05), 1);
}

const sizeOf = (deck: Deck, piece: Piece, paragraph: Paragraph, run: Run): number => resolveStyle(deck.theme, piece.base, paragraph, run).size;

/** Whether the words of `piece`, set as in `text` with nothing shrinking them, go into their box. */
function fitsAsSet(deck: Deck, slide: Slide, piece: Piece, text: Text): boolean {
  const { fit: _, ...plain } = text;
  return withScratch(deck, slide, (scratch) => {
    scratch.apply(setText(slide, piece, plain));
    return !scratch.issues().some((issue) => issue.rule === "text-overflow" && issue.element === piece.id);
  }) === true;
}

function largerText(deck: Deck, slide: Slide, piece: Piece): Operations | null {
  const text = mapRuns(piece.text, (run, paragraph) => {
    const floor = floorOf(deck, piece, paragraph);
    return isShown(run) && sizeOf(deck, piece, paragraph, run) < floor ? { ...run, size: Math.ceil(floor * 10) / 10 } : run;
  });
  // A box that shrinks its words would take the size away again.
  return fitsAsSet(deck, slide, piece, text) ? setText(slide, piece, text) : null;
}

/** Text that shrinks to fit its box, where that leaves it large enough to be read. */
function shrunkText(deck: Deck, slide: Slide, piece: Piece): Operations | null {
  if (piece.text.fit === "shrink" || piece.text.fit === "resize") return null;
  // How far the words may go down before the smallest of them are too small.
  let least = 0;
  for (const paragraph of piece.text.paragraphs) for (const run of paragraph.runs) if (isShown(run)) least = Math.max(least, floorOf(deck, piece, paragraph) / sizeOf(deck, piece, paragraph, run));
  // A style with a smallest size goes down in steps.
  const steps = shrinkSteps(textStyleOf(deck.theme, piece.base))?.filter((step) => step >= least);
  const scale = steps ? steps.at(-1) : least;
  if (!scale || scale >= 1) return null;
  const smaller = mapRuns(piece.text, (run, paragraph) => ({ ...run, size: sizeOf(deck, piece, paragraph, run) * scale }));
  return fitsAsSet(deck, slide, piece, smaller) ? setText(slide, piece, { ...piece.text, fit: "shrink" }) : null;
}

function distance(a: string, b: string): number {
  const [x, y] = [hexToRgb(a), hexToRgb(b)];
  return (x.r - y.r) ** 2 + (x.g - y.g) ** 2 + (x.b - y.b) ** 2;
}

/** Each colour of the text that cannot be read, changed for the nearest of the theme's that can. */
function readableText(deck: Deck, slide: Slide, piece: Piece): Operations | null {
  const colorOf = (run: Run, paragraph: Paragraph): string => resolveStyle(deck.theme, piece.base, paragraph, run).color;
  // A link has the theme's link colour, whatever its own.
  const runs = piece.text.paragraphs.flatMap((paragraph) => paragraph.runs.filter((run) => isShown(run) && !run.link).map((run) => ({ run, color: colorOf(run, paragraph) })));
  // Behind words that are marked is the marker, not what lint measured against.
  if (runs.some(({ run }) => run.highlight)) return null;
  return withScratch(deck, slide, (scratch) => {
    /** Whether the words set in `from` alone can be read in `to`. */
    const readable = (from: string, to: string): boolean => {
      const only: Text = { ...piece.text, paragraphs: piece.text.paragraphs.map((paragraph) => ({ ...paragraph, runs: paragraph.runs.filter((run) => isShown(run) && !run.link && colorOf(run, paragraph) === from).map((run) => ({ ...run, color: to })) })) };
      scratch.apply(setText(slide, piece, only));
      return !scratch.issues(false).some((issue) => issue.rule === "contrast" && issue.element === piece.id);
    };
    const changes = new Map<string, string>();
    for (const from of new Set(runs.map(({ color }) => color))) {
      if (readable(from, from)) continue;
      const hex = hexOf(deck.theme, from);
      if (!hex) return null;
      const near = COLOR_TOKENS.map((token) => ({ token, far: distance(hexOf(deck.theme, token) ?? "#000000", hex) })).sort((a, b) => a.far - b.far);
      const to = near.find(({ token }) => readable(from, token));
      if (!to) return null;
      changes.set(from, to.token);
    }
    if (changes.size === 0) return null;
    return setText(slide, piece, mapRuns(piece.text, (run, paragraph) => {
      const to = isShown(run) && !run.link ? changes.get(colorOf(run, paragraph)) : undefined;
      return to ? { ...run, color: to } : run;
    }));
  });
}

/** An empty box that nobody said anything about. */
function withoutEmpty(slide: Slide, element: Element): Operations | null {
  const empty = element.type === "image" ? element.src.trim() === "" : element.type === "text" || element.type === "shape" ? !element.text?.paragraphs.some((paragraph) => paragraph.runs.some(isShown)) : false;
  if (!empty || element.locked || element.alt?.trim() || slide.comments?.some((comment) => comment.element === element.id)) return null;
  return [["delete_elements", { slide: slide.id, ids: [element.id] }]];
}

/** Every word a slide holds, its notes and descriptions among them: what no fix may change. */
export function wordsOf(slide: Slide): string {
  const words: string[] = [];
  const walk = (value: unknown): void => {
    if (Array.isArray(value)) value.forEach(walk);
    else if (value !== null && typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        if (typeof inner !== "string") walk(inner);
        else if ((key === "t" || key === "alt" || key === "notes" || key === "text" || key === "name") && inner.trim() !== "") words.push(inner);
      }
    }
  };
  walk(slide);
  return JSON.stringify(words);
}

/** The faults a fix may not bring in while it takes another away. */
const WATCHED = new Set(["text-overflow", "off-slide", "overlap", "min-font", "contrast", "broken-link", "font-missing", "step-orphan"]);
const faultsOf = (issues: readonly Issue[]): Set<string> => new Set(issues.filter((issue) => WATCHED.has(issue.rule)).map((issue) => `${issue.rule}|${issue.element ?? ""}`));

const RULE_OF_KIND: Partial<Record<Kind, readonly string[]>> = { "small-text": ["min-font"], contrast: ["contrast"], overflow: ["text-overflow", "off-slide"], "empty-slot": ["empty-placeholder", "empty-text-box"] };

/** What puts `finding` right, as operations of one step of undo; null when it is a person's to decide. */
export function fixFor(deck: Deck, finding: Finding): Operations | null {
  if (!FIXABLE.has(finding.kind)) return null;
  const slide = deck.slides.find((one) => one.id === finding.slide);
  const element = slide?.elements.find((one) => one.id === finding.element);
  if (!slide || !element) return null;
  const piece = pieceOf(deck, slide, element);
  const operations =
    finding.kind === "empty-slot"
      ? withoutEmpty(slide, element)
      : !piece
        ? null
        : finding.kind === "small-text"
          ? largerText(deck, slide, piece)
          : finding.kind === "overflow"
            ? shrunkText(deck, slide, piece)
            : readableText(deck, slide, piece);
  if (!operations) return null;
  const good = withScratch(deck, slide, (scratch) => {
    const words = wordsOf(scratch.slide);
    const before = faultsOf(scratch.issues());
    scratch.apply(operations);
    const after = scratch.issues();
    const rules = RULE_OF_KIND[finding.kind] ?? [];
    return !after.some((issue) => issue.element === element.id && rules.includes(issue.rule)) && [...faultsOf(after)].every((fault) => before.has(fault)) && wordsOf(scratch.slide) === words;
  });
  return good ? operations : null;
}
