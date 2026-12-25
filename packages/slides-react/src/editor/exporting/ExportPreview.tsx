import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX, useMemo } from "react";

import { type PrintPage, pagesOf } from "../../export/print.tsx";
import { Notes } from "../../present/notes.tsx";
import { type ImageUrl, ScaledSlide, SlideBoundary, SlideView } from "../../render/index.ts";
import type { ExportChoices, ExportFormat } from "./choices.ts";

/** How many pages are drawn: enough to see what the file will be, few enough that a deck of a hundred slides opens at once. */
const SHOWN = 4;
/** How much of an outline is shown, in lines. */
const LINES = 60;

/** The pages the file will have. A web page is one screen for each slide, and so is a PowerPoint slide that is animated. */
export function previewPages(deck: Deck, slide: Slide, format: ExportFormat, choices: ExportChoices): PrintPage[] {
  const each = format === "pptx" ? choices.pptxSteps === "expand" : format !== "html" && choices.steps === "each";
  const only = choices.scope === "current";
  const slides = deck.slides.filter((one) => !one.hidden || (only && one.id === slide.id)).map((one) => (one.hidden ? { ...one, hidden: false } : one));
  const pages = pagesOf({ ...deck, slides }, { steps: each ? "each" : "final", notes: false });
  return only ? pages.filter((page) => page.slide.id === slide.id) : pages;
}

interface PreviewProps {
  deck: Deck;
  pages: readonly PrintPage[];
  /** What a page of the file is called; null where only the export can tell how many there will be. */
  unit: string | null;
  /** The outline, for the format that is only words. */
  outline: string | null;
  /** Whether the notes are drawn under each slide, as in a handout. */
  handout: boolean;
  imageUrl: ImageUrl;
}

function countOf(pages: number, unit: string | null): string {
  if (pages === 0) return "Every slide is hidden";
  if (unit === null) return pages > SHOWN ? "The first slides" : "";
  const all = `${pages} ${unit}${pages === 1 ? "" : "s"}`;
  return pages > SHOWN ? `The first ${SHOWN} of ${all}` : all;
}

/** The first pages of the file as they will be, and how many there are. */
export function ExportPreview({ deck, pages, unit, outline, handout, imageUrl }: PreviewProps): JSX.Element {
  const count = useMemo(() => deck.slides.filter((slide) => !slide.hidden).length, [deck]);
  if (outline !== null) {
    const lines = outline.split("\n");
    return (
      <div className="ks-xp-preview">
        <pre className="ks-xp-outline" tabIndex={0} aria-label="The beginning of the outline">
          {lines.slice(0, LINES).join("\n")}
          {lines.length > LINES ? "\n…" : ""}
        </pre>
      </div>
    );
  }
  const size = pages.length === 1 ? " is-one" : "";
  return (
    <div className="ks-xp-preview">
      <div className={`ks-xp-pages${size}`} aria-hidden="true">
        {pages.slice(0, SHOWN).map((page, i) => (
          <div key={`${page.slide.id}:${page.step ?? "-"}:${i}`} className="ks-xp-page">
            <ScaledSlide size={deck.size}>
              <SlideBoundary size={deck.size} on={[page.slide]}>
                <SlideView deck={deck} slide={page.slide} number={page.number} count={count} step={page.step} mode="export" imageUrl={imageUrl} />
              </SlideBoundary>
            </ScaledSlide>
            {handout ? (
              <div className="ks-xp-notes">
                <Notes markdown={page.slide.notes?.trim() || "No notes"} />
              </div>
            ) : null}
          </div>
        ))}
      </div>
      <p className="ks-xp-count">{countOf(pages.length, unit)}</p>
    </div>
  );
}
