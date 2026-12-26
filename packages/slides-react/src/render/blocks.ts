// Blocks of a page that are more than their text, such as a widget. A deck keeps one as the code it is written in (a code element whose
// language names the block), so every build and every export can read it. An app that knows how to draw one says so here, once, before
// the first slide is drawn; without a drawer the code stands there.

import type { ComponentType } from "react";

export interface SlideBlockProps {
  /** The block as it is written, without its fence. */
  source: string;
  /** Whether it can be used here: in the show, and nowhere else. */
  live: boolean;
  /** The room it has, in units of the slide. */
  width: number;
  height: number;
}

const drawers = new Map<string, ComponentType<SlideBlockProps>>();

/** Has every slide draw the code of `language` with `drawer`. */
export function drawBlocks(language: string, drawer: ComponentType<SlideBlockProps>): void {
  drawers.set(language.toLowerCase(), drawer);
}

export const drawerOf = (language: string | undefined): ComponentType<SlideBlockProps> | undefined => (drawers.size === 0 ? undefined : drawers.get((language ?? "").toLowerCase()));
