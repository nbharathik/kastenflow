// The panels beside the slide in the presenter's view: what comes next, with after how many clicks, and the notes.

import type { Deck } from "@kasten-slides/wasm";
import type { JSX } from "react";

import { SlideBoundary } from "../render/Boundary.tsx";
import { SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import type { ComesNext } from "./next-words.ts";
import { type Plan, type Position, type Spot, move, samePosition, spotAt } from "./plan.ts";
import { Fit } from "./presenter-layout/Fit.tsx";

interface Drawn {
  deck: Deck;
  plan: Plan;
  imageUrl: ImageUrl;
}

function Small({ deck, plan, imageUrl, of }: Drawn & { of: Spot }): JSX.Element {
  return (
    <SlideBoundary size={deck.size} on={[of.slide, of.step]}>
      <SlideView deck={deck} slide={of.slide} number={plan.numbers.get(of.slide.id) ?? 0} count={plan.count} step={of.steps > 0 ? of.step : undefined} mode="thumbnail" imageUrl={imageUrl} />
    </SlideBoundary>
  );
}

/** What the next two clicks bring, one after the other. */
function clicksAfter(plan: Plan, position: Position): Spot[] {
  const found: Spot[] = [];
  let at = position;
  for (let i = 0; i < 2; i++) {
    const after = move(plan, at, "right");
    const spot = samePosition(after, at) ? null : spotAt(plan, after);
    if (!spot) break;
    found.push(spot);
    at = after;
  }
  return found;
}

export interface NextPanelProps extends Drawn {
  position: Position;
  next: ComesNext;
  /** Also show what the next two clicks bring. */
  then: boolean;
  /** Goes to the next slide. */
  onNext(): void;
}

export function NextPanel({ next, then, position, onNext, ...drawn }: NextPanelProps): JSX.Element {
  const after = then ? clicksAfter(drawn.plan, position) : [];
  return (
    <section key="next" className="ks-pv-next" aria-label="Next">
      <div className="ks-pv-next-in">
        {next.slide ? (
          <button type="button" className="ks-pv-next-slide" onClick={onNext} aria-label="Go to the next slide" title="Go to the next slide">
            <Fit deck={drawn.deck}>
              <Small {...drawn} of={next.slide} />
            </Fit>
          </button>
        ) : null}
        <div className="ks-pv-next-words">
          <h2 className="ks-pv-heading">{next.slide ? "Next" : "End of the talk"}</h2>
          {next.title ? <p className="ks-pv-next-title">{next.title}</p> : null}
          {next.line ? <p className="ks-pv-next-line">{next.line}</p> : null}
        </div>
      </div>
      {after.length > 0 ? (
        <div className="ks-pv-then" aria-label="The next two clicks">
          {after.map((of) => (
            <Fit key={`${of.slide.id}:${of.step}`} deck={drawn.deck} strip>
              <Small {...drawn} of={of} />
            </Fit>
          ))}
        </div>
      ) : null}
    </section>
  );
}
