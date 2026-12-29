// The slides as reveal.js sees them: a section for each slide, a stack for a slide with backup slides under it,
// and a marker for each step, which reveal.js counts as its fragments. reveal.js does the moving between
// slides and steps; what a slide looks like at a step is drawn by the renderer (StepSlide), not by fragments.

import { Slide as RevealSlide, Stack } from "@revealjs/react";
import type { Slide } from "@kasten-slides/wasm";
import { type JSX, memo, useCallback, useMemo, useRef, useState } from "react";

import { SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import { SlideBoundary } from "../render/Boundary.tsx";
import { type Plan, type Position, spotAt, stepFor, stepsOf } from "./plan.ts";
import { type Arrivals, arrivalsOf, sectionAttributes } from "./section.ts";
import { StepSlide } from "./StepSlide.tsx";

/** Slides this far from the one on the screen (in columns) are drawn ahead of time; the rest wait until they are near. */
export const DRAW_AHEAD = 2;
/** A deck this short is drawn whole. */
const SHORT_DECK = 24;

/** The markers reveal.js steps through: one for each step of a slide, seen by nobody and read out to those who cannot see. */
function Markers({ steps }: { steps: number }): JSX.Element {
  return (
    <>
      {Array.from({ length: steps }, (_, i) => (
        <span key={i} className="fragment ks-show-step" data-fragment-index={i}>
          Step {i + 1} of {steps}
        </span>
      ))}
    </>
  );
}

interface SectionProps {
  slide: Slide;
  step: number;
  drawn: boolean;
  live: boolean;
  /** The slide is next to the one on the screen, on the way there or back: its videos are mounted early and wait. */
  ready: boolean;
  /** The deck's slides, and the plan they were laid out in. */
  plan: Plan;
  imageUrl: ImageUrl;
  arrivals: Arrivals;
  /** The last slide that was drawn, for the audience to go on looking at when this one cannot be. Only on the slide on the screen. */
  good?: Slide | null;
  onBroken?: ((slide: string) => void) | undefined;
}

const Section = memo(function Section({ slide, step, drawn, live, ready, plan, imageUrl, arrivals, good = null, onBroken }: SectionProps): JSX.Element {
  const { deck } = plan;
  const broken = useCallback(() => onBroken?.(slide.id), [onBroken, slide.id]);
  const instead = good ? <SlideView deck={deck} slide={good} number={plan.numbers.get(good.id) ?? 0} count={plan.count} mode="present" imageUrl={imageUrl} /> : null;
  const attributes = sectionAttributes(slide, arrivals.arrival(slide), arrivals.run(slide));
  // The section and its steps stay whatever happens to the drawing, so that reveal.js and its keys go on past a slide that throws.
  return (
    <RevealSlide {...attributes}>
      {drawn ? (
        <SlideBoundary size={deck.size} on={[slide, step]} instead={instead && <div className="ks-show-slide" style={{ width: deck.size.w, height: deck.size.h }}>{instead}</div>} {...(live ? { onBroken: broken } : {})}>
          <StepSlide deck={deck} slide={slide} number={plan.numbers.get(slide.id) ?? 0} count={plan.count} step={step} live={live} ready={ready} imageUrl={imageUrl} />
        </SlideBoundary>
      ) : null}
      <Markers steps={stepsOf(slide)} />
    </RevealSlide>
  );
});

export interface DeckTreeProps {
  plan: Plan;
  position: Position;
  /** Where the audience was on the slide before this one, which stays drawn, at the step it was on, while the new one arrives. */
  before: Position | null;
  /** The overview is up: every slide is drawn. */
  overview: boolean;
  /** Where the drawing ahead is centred; it may lag behind the position, so that getting to a slide is not held up by the ones near it. */
  around: number;
  imageUrl: ImageUrl;
  /** The slide on the screen could not be drawn. */
  onBroken?: (slide: string) => void;
}

/** The slide that was on the screen before this one and was drawn. A slide that could not be is never the one to show instead of another. */
function useLastGood(plan: Plan, position: Position): { slide: Slide | null; told(onBroken: DeckTreeProps["onBroken"]): (slide: string) => void } {
  const slide = spotAt(plan, position)?.slide ?? null;
  const [bad] = useState(() => new Set<string>());
  const [seen] = useState<{ now: Slide | null; before: Slide | null }>(() => ({ now: null, before: null }));
  if (slide !== null && slide.id !== seen.now?.id) {
    if (seen.now && !bad.has(seen.now.id)) seen.before = seen.now;
    seen.now = slide;
  }
  const latest = useRef<DeckTreeProps["onBroken"]>(undefined);
  const [tell] = useState(() => (id: string) => {
    bad.add(id);
    latest.current?.(id);
  });
  return {
    slide: seen.before,
    told: (onBroken) => {
      latest.current = onBroken;
      return tell;
    },
  };
}

/** The slides and stacks, in order. */
export function DeckTree({ plan, position, before, overview, around, imageUrl, onBroken }: DeckTreeProps): JSX.Element {
  const good = useLastGood(plan, position);
  const arrivals = useMemo(() => arrivalsOf(plan), [plan]);
  const everything = overview || plan.columns.length <= SHORT_DECK;

  const columns = plan.columns.map((column, h) => {
    const sections = column.slides.map((slide, v) => {
      const here = h === position.h && v === position.v;
      const going = !overview && !here && before !== null && h === before.h && v === before.v;
      // The column on the screen is drawn whole; the ones near it, at their top; the rest when they come near.
      const drawn = here || going || everything || h === position.h || (Math.abs(h - around) <= DRAW_AHEAD && v === 0);
      // The slides one move away (along the row, or down and up a column) have their videos mounted already.
      const ready = !here && !overview && ((h === position.h && Math.abs(v - position.v) === 1) || (v === 0 && Math.abs(h - position.h) === 1));
      return (
        <Section
          key={slide.id}
          slide={slide}
          step={stepFor(plan, going ? before : position, h, v)}
          drawn={drawn}
          live={here && !overview}
          ready={ready}
          plan={plan}
          imageUrl={imageUrl}
          arrivals={arrivals}
          {...(here ? { good: good.slide, onBroken: good.told(onBroken) } : {})}
        />
      );
    });
    const only = sections[0];
    return sections.length === 1 && only ? only : <Stack key={column.slides[0]?.id ?? h}>{sections}</Stack>;
  });
  return <>{columns}</>;
}
