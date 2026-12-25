import type { Slide, Theme } from "@kasten-slides/wasm";

import { colorOf, layoutOf } from "../theme/index.ts";

/** The colour behind a slide: its own background's, or else its layout's. An animation on it has it as its paper. */
export const paperOf = (theme: Theme, slide: Slide): string => colorOf(theme, (slide.background ?? layoutOf(theme, slide.layout)?.background)?.color ?? "bg1");
