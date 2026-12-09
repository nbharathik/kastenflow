// What a show does to the stage it is drawn on, apart from reveal.js: where the keys go, and which words are links the keyboard can reach.

import { type RefObject, useEffect } from "react";

import { kindOfLink, linkHint } from "../pages/follow.ts";
import type { Deck } from "@kasten-slides/wasm";

/** Keys go to the stage, not to whatever had the focus before it; the focus goes back when the show ends. */
export function useStageFocus(stage: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    before?.blur();
    stage.current?.focus({ preventScroll: true });
    return () => before?.focus({ preventScroll: true });
  }, [stage]);
}

/** The words that link are reached by Tab too, and say where they go. Looked at again when the slide or the deck changes. */
export function useLinkTabs(stage: RefObject<HTMLElement | null>, where: unknown, deck: Deck): void {
  useEffect(() => {
    const root = stage.current;
    if (!root) return;
    for (const node of root.querySelectorAll<HTMLElement>(".ks-text-link[data-href]:not([tabindex])")) {
      // An address that could run is not a link here: it is words.
      if (kindOfLink(node.dataset.href) === null) continue;
      node.tabIndex = 0;
      node.setAttribute("role", "link");
      if (!node.title) node.title = linkHint(node.dataset.href ?? "");
    }
  }, [stage, where, deck]);
}
