// What is behind the words. A colour may become one of the theme's only when what stands on it, or it on something, can still be read, so
// each colour on a slide is known with what is painted under it: the page, the layout's shapes and the elements lower in the stack.

import type { Element, Fill, Gradient, Slide, Theme } from "@kasten-slides/wasm";

import { type Box, hexOf, layoutOf } from "../../theme/index.ts";
import { over } from "./colour.ts";
import { type Drawn, drawnOn } from "./walk.ts";

/** One use of a colour: what it is now and, once it is decided, what it becomes. */
export interface Paint {
  hex: string;
  next?: string;
}

/** Something painted under words; null is a picture, whose colours are not known. A blend has several paints. */
export type Layer = { paints: Paint[]; alpha: number } | null;

const holds = (box: Box, x: number, y: number): boolean => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** The colours a point can have under these layers; null where a picture shows. `now` picks the colour of a paint. */
export function groundOf(layers: readonly Layer[], now: (paint: Paint) => string): string[] | null {
  let ground: string[] | null = null;
  for (const layer of layers) {
    if (!layer) ground = null;
    else if (layer.alpha >= 0.99) ground = layer.paints.map(now);
    else if (ground) ground = [...new Set(ground.flatMap((under) => layer.paints.map((paint) => over(now(paint), layer.alpha, under))))];
  }
  return ground;
}

const fixed = (theme: Theme, color: string | null | undefined): Paint[] => {
  const hex = color ? hexOf(theme, color) : null;
  return hex ? [{ hex }] : [];
};

/** The layer of a fill, or none when it has no colour that can be told. */
export function fillLayer(theme: Theme, fill: Fill | null | undefined, gradient?: Gradient | null, opacity = 1): Layer[] {
  const stops = gradient?.stops ?? [];
  const paints = stops.length > 0 ? stops.flatMap((stop) => fixed(theme, stop.color)) : fixed(theme, fill?.color);
  const alpha = stops.length > 0 ? Math.min(...stops.map((stop) => stop.alpha ?? 1)) : (fill?.alpha ?? 1);
  return paints.length > 0 ? [{ paints, alpha: alpha * opacity }] : [];
}

const isPicture = (element: Element): boolean => ["image", "video", "embed", "raw"].includes(element.type);

export interface Stack {
  /** What is under everything of the slide's own. */
  page: Layer;
  drawn: Drawn[];
  /** The fill of each drawn element, by its place. */
  fills: Layer[][];
  /** The layers under the middle of the element at a place, its own fill left out. */
  under(at: number): Layer[];
}

export function stackOf(theme: Theme, slide: Slide): Stack {
  const layout = layoutOf(theme, slide.layout);
  const background = slide.background ?? layout?.background;
  const paper = fixed(theme, background?.color);
  const page: Layer = background?.image ? null : { paints: paper.length > 0 ? paper : fixed(theme, "bg1"), alpha: 1 };
  const fillsOf = ({ element }: Drawn): Layer[] => (isPicture(element) ? [null] : fillLayer(theme, element.style?.fill, element.style?.gradient, element.style?.opacity ?? 1));
  const below = drawnOn(theme, slide.layout, [...(layout?.hideMaster ? [] : (theme.master ?? [])), ...(layout?.elements ?? [])]);
  const drawn = drawnOn(theme, slide.layout, slide.elements);
  const all = [...below, ...drawn];
  const layers = all.map(fillsOf);
  return {
    page,
    drawn,
    fills: layers.slice(below.length),
    under(at) {
      const box = drawn[at]?.box;
      if (!box) return [page];
      const [x, y] = [box.x + box.w / 2, box.y + box.h / 2];
      return [page, ...all.slice(0, below.length + at).flatMap((lower, i) => (lower.box && holds(lower.box, x, y) ? layers[i]! : []))];
    },
  };
}
