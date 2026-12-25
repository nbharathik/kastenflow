// What the file will look like, one page at a time.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useMemo, useState } from "react";

import { PAPER, SheetView, sheetsOf } from "../../export/handout.tsx";
import { pngPages } from "../../export/png.ts";
import { type PrintOptions, type PrintPage, isHandout, pagesOf } from "../../export/print.tsx";
import { type ImageUrl, ScaledSlide, SlideBoundary, SlideView } from "../../render/index.ts";
import { IconButton } from "../ui/Button.tsx";
import { type ExportChoices, type ExportKind, isAway, pagesFor } from "./choices.ts";

interface PreviewProps {
  deck: Deck;
  kind: ExportKind;
  choices: ExportChoices;
  /** The id of the slide being edited: the page the preview opens at. */
  current: string;
  imageUrl: ImageUrl;
  /** The deck as text, for the outline. */
  outline: () => string;
}

/** The pages of the file: slides, or paper with slides on it. */
function layoutOf(kind: ExportKind, choices: ExportChoices): PrintOptions {
  if (kind === "handout") return pagesFor(choices.handout.sheet);
  if (kind === "print") return pagesFor(choices.print.sheet, choices.print.steps);
  if (kind === "pdf") return { steps: choices.pdf.steps, notes: false };
  if (kind === "pptx") return { steps: choices.pptx.steps === "expand" ? "each" : "final", notes: false };
  return { steps: "final", notes: false };
}

export function ExportPreview({ deck, kind, choices, current, imageUrl, outline }: PreviewProps): JSX.Element {
  const layout = layoutOf(kind, choices);
  const one = kind === "png" ? choices.png : kind === "pptx" && choices.pptx.scope === "current" ? { ...choices.png, scope: "current" as const, steps: layout.steps } : null;
  // What goes to PowerPoint is not what goes on paper: a backup slide stays out, and a hidden one can go in.
  const shown = kind === "pptx" ? { ...deck, slides: choices.pptx.includeHidden ? deck.slides.map((slide) => ({ ...slide, hidden: false })) : deck.slides.filter((slide) => !isAway(slide)) } : deck;
  const pages: PrintPage[] = one ? pngPages(deck, one, current) : pagesOf(shown, layout);
  const sheets = isHandout(layout) ? sheetsOf(deck, pages, layout.perPage) : null;
  const total = sheets?.length ?? pages.length;
  const start = useMemo(() => Math.max(0, pages.findIndex(({ slide }) => slide.id === current)), []); // where it opens, not where it stands
  const [at, setAt] = useState(sheets ? 0 : start);
  const place = Math.min(at, Math.max(total - 1, 0));
  const words = useMemo(() => (kind === "markdown" ? outline() : ""), [kind, outline]);
  if (kind === "markdown") {
    return (
      <pre className="ks-xp-outline" tabIndex={0} aria-label="Preview of the outline">
        {words}
      </pre>
    );
  }
  if (total === 0) return <p className="ks-dg-note">{kind === "pptx" ? "Every slide in this deck is hidden or a backup, so" : "Every slide in this deck is hidden, so"} there is nothing to save.</p>;
  const page = pages[place];
  const sheet = sheets?.[place];
  const count = deck.slides.filter((slide) => !slide.hidden).length;
  const word = kind === "png" ? "Picture" : sheets || kind === "pdf" || kind === "print" ? "Page" : "Slide";
  return (
    <figure className="ks-xp-preview" data-paper={sheets ? "" : undefined}>
      <ScaledSlide size={sheet ? PAPER : deck.size} className="ks-xp-page">
        {sheet ? (
          <SheetView deck={deck} sheet={sheet} perPage={layout.perPage} at={place + 1} of={total} imageUrl={imageUrl} />
        ) : page ? (
          <SlideBoundary size={deck.size} on={[page.slide]}>
            <SlideView deck={deck} slide={page.slide} number={page.number} count={count} step={page.step} mode="export" imageUrl={imageUrl} />
          </SlideBoundary>
        ) : null}
      </ScaledSlide>
      <figcaption className="ks-xp-turn">
        <IconButton icon="chevron-left" label={`${word} before`} disabled={place === 0} onClick={() => setAt(place - 1)} />
        <span aria-live="polite">{`${word} ${place + 1} of ${total}`}</span>
        <IconButton icon="chevron-right" label={`Next ${word.toLowerCase()}`} disabled={place >= total - 1} onClick={() => setAt(place + 1)} />
      </figcaption>
    </figure>
  );
}
