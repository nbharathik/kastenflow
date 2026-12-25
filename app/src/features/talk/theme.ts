// The look of a talk's slides: a built-in theme by its name, or a template deck of the vault by its path.

import { loadSlides, TalkMaker, themeCards } from "@kasten-slides/wasm";

import type { VaultClient } from "../../lib/vault/types";

export const USUAL_THEME = "Light";

/** A theme ready to make slides with. */
export interface LoadedTheme {
  /** What the page's `slides-theme` says; the usual one when it says nothing or something that is not there. */
  name: string;
  /** The text of a template deck of the person's own. */
  template: string | null;
}

/** Loads the slide engine, and the theme with it. A theme that is not there gives the usual one: the talk is not held up by its look. */
export async function loadTheme(client: VaultClient, wanted: string | undefined): Promise<LoadedTheme> {
  const own = wanted?.endsWith(".deck") ? wanted : null;
  const [, template] = await Promise.all([loadSlides(), own ? client.deck(own).then((file) => file.text, () => null) : null]);
  if (own && template !== null) return { name: own, template };
  const name = themeCards().find((card) => card.name.toLowerCase() === wanted?.trim().toLowerCase())?.name;
  return { name: name ?? USUAL_THEME, template: null };
}

/** What makes the slides. A template deck that cannot be read any more gives the usual look. */
export function makerFor(theme: LoadedTheme): TalkMaker {
  if (theme.template === null) return TalkMaker.create(theme.name);
  try {
    return TalkMaker.fromTemplate(theme.template);
  } catch {
    return TalkMaker.create(USUAL_THEME);
  }
}
