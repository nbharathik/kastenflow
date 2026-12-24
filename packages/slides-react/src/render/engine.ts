// The deck engine, as the drawing of a slide needs it: code, charts, chats, citations and their like are written out by it. A window
// with an editor in it has loaded it; a page that shows a deck, the home of the slides and the presenter's window have not. So a slide
// that has one of these asks for the engine, and is drawn again once it is there.

import { type Element, loadSlides, slidesLoaded } from "@kasten-slides/wasm";
import { useEffect, useState, useSyncExternalStore } from "react";

/** The elements that are drawn as the primitives the engine writes them out as. A formula is not one of them: KaTeX draws it (see `MathView`). */
export const EXPANDED: ReadonlySet<string> = new Set(["code", "chat", "token-probs", "card-grid", "citation", "step-label", "embed", "video", "chart", "timer", "qr", "audio"]);

/** Whether one of those is among these elements, in groups too. */
export const needsEngine = (elements: readonly Element[]): boolean => elements.some((element) => EXPANDED.has(element.type) || (element.type === "group" && needsEngine(element.children)));

/** How the engine stands: there, on its way, or not to be had (what needs it is then a box with its name on it). */
export type EngineState = "ready" | "loading" | "failed";

const unchanging = () => () => {};

/** Whether this is drawn where it can be drawn again: not so for markup that is made once, for a file or a picture. */
const useLive = (): boolean => useSyncExternalStore(unchanging, () => true, () => false);

/**
 * The state of the engine, asking for it when it is needed. A load that failed is tried again by the next view that needs it. Markup
 * that is made once cannot wait: without an engine what needs it is a box there, rather than nothing.
 */
export function useEngine(needed: boolean): EngineState {
  const live = useLive();
  const [state, setState] = useState<EngineState>(() => (slidesLoaded() ? "ready" : live ? "loading" : "failed"));
  useEffect(() => {
    if (!needed || state !== "loading") return;
    let shown = true;
    const settle = (next: EngineState) => () => {
      if (shown) setState(next);
    };
    loadSlides().then(settle("ready"), settle("failed"));
    return () => {
      shown = false;
    };
  }, [needed, state]);
  return state;
}
