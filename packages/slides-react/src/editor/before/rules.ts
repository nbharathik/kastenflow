// Turning what lint found, and what the host said of the deck's pictures and pages, into the findings of the check before a talk. Pure:
// one slide at a time, so that a change to one slide costs one slide.

import type { Deck, Element, Issue, Slide, Theme } from "@kasten-slides/wasm";

import { boxOf } from "../../theme/index.ts";
import { labelOf } from "../panels/steps/model.ts";
import { type PageUse, type PictureUse, type WebUse, isRemote, pagesOf, picturesOf, webOf } from "../preflight/scan.ts";
import { findElement } from "../session/scope.ts";
import type { Finding, Kind } from "./kinds.ts";

/** What a slide (or the theme) names outside itself. */
export interface Scan {
  pictures: readonly PictureUse[];
  pages: readonly PageUse[];
  web: readonly WebUse[];
}

/** What is known of the outside. What is not known yet is not found fault with. */
export interface Facts {
  /** Pictures that were looked at, by path: whether each is there, and its size in pixels when that can be told. */
  pictures: ReadonlyMap<string, { there: boolean; width?: number; height?: number }>;
  /** The names of the pages the host has; null when it cannot say. */
  pages: ReadonlySet<string> | null;
  /** Web addresses the person had looked at: whether each answered. */
  web: ReadonlyMap<string, boolean>;
}

/** The kind each of lint's rules is listed under. */
const KIND_OF_RULE: Readonly<Record<string, Kind>> = {
  "min-font": "small-text",
  "word-count": "too-much",
  "text-overflow": "overflow",
  contrast: "contrast",
  "missing-alt": "description",
  "broken-link": "link",
  "font-missing": "font",
  "empty-placeholder": "empty-slot",
  "empty-text-box": "empty-slot",
};

/** How wide the picture of a projector is, in pixels: Full HD. */
const PROJECTOR = 1920;
/** A picture with fewer of its own pixels than this share of the projector's looks soft. */
const LEAST_SHARPNESS = 0.5;
/** A smaller picture than this (slide units) is an icon, on which nobody sees it. */
const LEAST_SIDE = 48;

export const scanSlide = (slide: Slide): Scan => scan({ slides: [slide], theme: null } as unknown as Deck);
export const scanTheme = (theme: Theme): Scan => scan({ slides: [], theme } as unknown as Deck);
const scan = (part: Deck): Scan => ({ pictures: picturesOf(part), pages: pagesOf(part), web: webOf(part) });

/** The element of the slide's own list that is `id` or holds it: what can be selected without going into a group. */
export function topOf(slide: Slide, id: string): Element | undefined {
  return slide.elements.find((element) => findElement([element], id) !== undefined);
}

const nameOf = (path: string): string => path.split(/[\\/]/).pop() || path;

/** The pictures of an element, itself or in a group, with no words for a person who cannot see them. */
function undescribed(element: Element): Element[] {
  if (element.type === "group") return element.children.flatMap(undescribed);
  return element.type === "image" && element.src.trim() !== "" && (element.alt == null || (element.alt !== "" && element.alt.trim() === "")) ? [element] : [];
}

/** How sharp a picture is on a projector: its own pixels for each of the projector's, along the side that has the fewest. */
export function sharpness(size: { width: number; height: number }, shown: { w: number; h: number }, crop: { left: number; top: number; right: number; bottom: number } | null | undefined, slideWidth: number): number {
  const across = size.width * (1 - (crop?.left ?? 0) - (crop?.right ?? 0));
  const down = size.height * (1 - (crop?.top ?? 0) - (crop?.bottom ?? 0));
  return Math.min(across / shown.w, down / shown.h) / (PROJECTOR / slideWidth);
}

function softPictures(deck: Pick<Deck, "theme" | "size">, slide: Slide, facts: Facts): Element[] {
  return slide.elements.filter((element) => {
    if (element.type !== "image" || isRemote(element.src) || /\.svg$/i.test(element.src)) return false;
    const known = facts.pictures.get(element.src);
    const box = boxOf(deck.theme, slide.layout, element);
    if (!known?.there || !known.width || !known.height || !box || Math.max(box.w, box.h) < LEAST_SIDE || box.w <= 0 || box.h <= 0) return false;
    return sharpness({ width: known.width, height: known.height }, box, element.crop, deck.size.w) < LEAST_SHARPNESS;
  });
}

/** What the outside says about what a slide names; `slide` is null for the theme. */
function outside(slide: Slide | null, scanned: Scan, facts: Facts, add: (kind: Kind, element: string | null, which: string, detail: string) => void): void {
  for (const use of scanned.pictures) if (facts.pictures.get(use.path)?.there === false) add("missing-picture", use.element, use.path, nameOf(use.path));
  if (slide === null) return;
  for (const use of scanned.pages) {
    if (!facts.pages || facts.pages.has(use.path)) continue;
    // What was made from a page keeps what the page said; only a link, and a page shown live, need it to be there.
    if (use.how === "link" || (use.element && findElement(slide.elements, use.element)?.type === "embed")) add("link", use.element, use.path, `“${nameOf(use.path)}” is not in your notes any more`);
  }
  for (const use of scanned.web) if (facts.web.get(use.address) === false) add("web", use.element, use.address, use.address);
}

/** The findings of one slide, or of the theme when `slide` is null. */
export function findingsOf(deck: Pick<Deck, "theme" | "size">, slide: Slide | null, issues: readonly Issue[], scanned: Scan, facts: Facts): Finding[] {
  const found = new Map<string, Finding>();
  const add = (kind: Kind, element: string | null, which = "", detail = ""): void => {
    const key = [kind, slide?.id ?? "", element ?? "", which].join("|");
    const it = element && slide ? findElement(slide.elements, element) : undefined;
    // Two faults of one kind in one thing are one row: what puts it right puts both right.
    if (!found.has(key)) found.set(key, { key, kind, slide: slide?.id ?? null, element, detail: detail || (it ? labelOf(it) : "") });
  };
  for (const issue of issues) {
    const element = issue.element ?? null;
    const at = element && slide ? findElement(slide.elements, element) : undefined;
    // Words that run off the slide's edge are cut off too.
    const kind = issue.rule === "off-slide" && at?.type === "text" ? "overflow" : KIND_OF_RULE[issue.rule];
    if (!kind) continue;
    if (kind === "description" && at?.type === "group") for (const picture of undescribed(at)) add(kind, picture.id);
    else if (kind === "link" || kind === "font") add(kind, element, issue.message, issue.message);
    else add(kind, element);
  }
  if (slide) for (const picture of softPictures(deck, slide, facts)) add("sharp", picture.id);
  outside(slide, scanned, facts, add);
  return [...found.values()];
}
