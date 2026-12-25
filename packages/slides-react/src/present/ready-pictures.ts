// The pictures of the slides one press away, fetched and decoded while the talk rests on this one. A picture that is only in the page
// is decoded when it is first painted, so a large photo came in a moment after its slide, or after the step that shows it.

import { type Deck, type Slide, picturePaths } from "@kasten-slides/wasm";
import { useEffect, useState } from "react";

import type { ImageUrl } from "../render/index.ts";
import type { Plan, Position } from "./plan.ts";

/** The slides to have ready at a place, the likeliest first: this one (for its later steps), the next two, the backup slides beside it, the one before. */
export function slidesNear(plan: Plan, { h, v }: Position): Slide[] {
  const column = plan.columns[h]?.slides ?? [];
  const near = [column[v], plan.columns[h + 1]?.slides[0], plan.columns[h + 2]?.slides[0], column[v + 1], column[v - 1], plan.columns[h - 1]?.slides[0]];
  return [...new Set(near.filter((slide) => slide !== undefined))];
}

/** Pictures kept decoded. The ones no longer asked for are let go, so that a long talk does not hold every photo it has shown. */
export class ReadyPictures {
  private readonly held = new Map<string, HTMLImageElement>();

  constructor(private readonly make: () => HTMLImageElement = () => new Image()) {}

  /** Has these addresses ready, and no others. */
  want(urls: readonly string[]): void {
    for (const url of [...this.held.keys()]) if (!urls.includes(url)) this.held.delete(url);
    for (const url of urls) {
      if (this.held.has(url)) continue;
      const image = this.make();
      image.src = url;
      this.held.set(url, image);
      // One that cannot be read is said by the slide that has it, and by the look over the deck before the show. It is asked for again later.
      image.decode?.().catch(() => void (this.held.get(url) === image && this.held.delete(url)));
    }
  }
}

/** Keeps the pictures round a place of the talk ready. `at` may lag behind the place itself: the slide on the screen comes first. */
export function useReadyPictures(plan: Plan, at: Position, imageUrl: ImageUrl): void {
  const [ready] = useState(() => new ReadyPictures());
  const { h, v } = at;
  useEffect(() => {
    const slides = slidesNear(plan, { h, v, f: -1 });
    const urls = picturePaths({ ...plan.deck, slides } as Deck).flatMap((path) => imageUrl(path) ?? []);
    ready.want([...new Set(urls)]);
  }, [ready, plan, h, v, imageUrl]);
  useEffect(() => () => ready.want([]), [ready]);
}
