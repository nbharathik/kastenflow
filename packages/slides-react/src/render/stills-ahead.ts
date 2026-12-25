// The stills of animations made ahead of time: what draws a slide only once (an export, a printout) waits for this first.

import type { Slide, Theme } from "@kasten-slides/wasm";

import { animationFiles } from "../animation/find.ts";
import { colorOf } from "../theme/index.ts";

export async function stillsFor(slides: readonly Slide[], theme: Theme, imageUrl: ((src: string) => string | undefined) | undefined, paperOf: (slide: Slide) => string = () => colorOf(theme, "bg1")): Promise<void> {
  if (animationFiles(slides).length === 0) return;
  const { askStill } = await import("./still-draw.ts");
  await Promise.all(
    slides.flatMap((slide) =>
      animationFiles([slide]).map(async (src) => {
        const url = imageUrl ? imageUrl(src) : src;
        if (url) await askStill(url, theme, paperOf(slide));
      }),
    ),
  );
}
