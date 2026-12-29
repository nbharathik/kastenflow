// The deck's colours and letters as an animation takes them. It loads the animation package, so only what is itself loaded with the first
// animation may import it at the top.

import { type AnimationTheme, themeFromDeck } from "@kasten-slides/animation";
import type { Theme } from "@kasten-slides/wasm";

export const lookOf = (theme: Theme, paper?: string): AnimationTheme => themeFromDeck({ ...theme.colors } as Record<string, string>, { body: theme.fonts.body.family, heading: theme.fonts.heading.family }, paper);
