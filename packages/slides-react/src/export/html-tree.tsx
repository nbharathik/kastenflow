// The slides of the exported web page as markup: the sections reveal.js moves between, each with a layer for every step of the
// slide (the page shows the one for the steps taken), and, only when asked, the speaker notes kept beside it for the page that scrolls.

import type { Deck, Slide } from "@kasten-slides/wasm";
import { type JSX } from "react";

import { drawsTitle } from "../editor/access/check.ts";
import { readingOrderOf } from "../editor/access/reading-order.ts";
import { slideTitle } from "../editor/dialogs/slide-title.ts";
import { Notes } from "../present/notes.tsx";
import { type Plan, stepsOf } from "../present/plan.ts";
import { type Arrivals, arrivalsOf, sectionAttributes } from "../present/section.ts";
import { SlideView } from "../render/index.ts";
import { ExportFrames } from "./html-frames.tsx";
import { LivingPlaces, type PlacedAnimation } from "./html-living.tsx";

/** The address of a picture on a slide: the still of an animation is in the colours of the slide it is on. */
export type PictureUrl = (path: string, slide: Slide) => string | undefined;

interface SectionProps {
  deck: Deck;
  slide: Slide;
  number: number;
  count: number;
  imageUrl: PictureUrl;
  arrivals: Arrivals;
  /** Whether the speaker notes are kept in the page. */
  notes: boolean;
  /** The animations of the slide that live in the page. */
  living: readonly PlacedAnimation[];
}

function Section({ deck, slide, number, count, imageUrl, arrivals, notes, living }: SectionProps): JSX.Element {
  const steps = stepsOf(slide);
  const pictureUrl = (path: string) => imageUrl(path, slide);
  // A screen reader is told the slide's name, its title even where the slide does not draw it, and the order to read it in.
  const title = slide.access?.title?.trim();
  const unseen = title && !drawsTitle(slide) ? title : null;
  const name = `Slide ${number}: ${unseen ?? slideTitle(slide)}`;
  const order = readingOrderOf(slide, deck.theme).map((element) => element.id);
  return (
    <section {...sectionAttributes(slide, arrivals.arrival(slide), arrivals.run(slide))}>
      {unseen ? <h2 className="ks-show-unseen">{unseen}</h2> : null}
      {Array.from({ length: steps + 1 }, (_, step) => (
        <div key={step} className="ks-show-layer" data-step={step} hidden={step !== 0}>
          <div className="ks-show-slide" style={{ width: deck.size.w, height: deck.size.h }}>
            <SlideView deck={deck} slide={slide} number={number} count={count} step={steps > 0 ? step : undefined} mode="present" imageUrl={pictureUrl} reads={{ prefix: `${slide.id}-${step}`, name, order }} />
            <ExportFrames deck={deck} slide={slide} step={steps > 0 ? step : -1} />
          </div>
        </div>
      ))}
      <LivingPlaces deck={deck} slide={slide} living={living} />
      {Array.from({ length: steps }, (_, i) => (
        <span key={i} className="fragment ks-show-step" data-fragment-index={i}>
          Step {i + 1} of {steps}
        </span>
      ))}
      {notes && slide.notes && slide.notes.trim() !== "" ? (
        <aside className="ks-show-notes-store" hidden>
          <Notes markdown={slide.notes} />
        </aside>
      ) : null}
    </section>
  );
}

const NONE: readonly PlacedAnimation[] = [];

/** The `.reveal` element of the page: all the slides, a stack for each slide with backups. */
export function ExportTree({ plan, imageUrl, notes = false, living }: { plan: Plan; imageUrl: PictureUrl; notes?: boolean; living?: ReadonlyMap<string, readonly PlacedAnimation[]> | undefined }): JSX.Element {
  const { deck } = plan;
  const arrivals = arrivalsOf(plan);
  const section = (slide: Slide) => <Section key={slide.id} deck={deck} slide={slide} number={plan.numbers.get(slide.id) ?? 0} count={plan.count} imageUrl={imageUrl} arrivals={arrivals} notes={notes} living={living?.get(slide.id) ?? NONE} />;
  return (
    <div className="reveal ks-show-reveal">
      <div className="slides">
        {plan.columns.map((column) => {
          const [only, ...rest] = column.slides;
          if (only && rest.length === 0) return section(only);
          return <section key={only?.id}>{column.slides.map(section)}</section>;
        })}
      </div>
    </div>
  );
}
