import { DeckEngine, type Colors, type Deck, type Theme, type ThemeCard, builtInThemes, themeCards } from "@kasten-slides/wasm";

/** A built-in theme, and its colours for a strip on its card. */
export interface ThemeChoice {
  name: string;
  /** What it is for, in a few words. */
  about: string;
  /** Kept from an earlier version, as it was. */
  earlier: boolean;
  colors: Colors | null;
  /** A deck of the theme with its example slides, for drawing a card's thumbnail; null where the engine is not loaded. */
  sample: Deck | null;
}

const FALLBACK = ["Light", "Dark", "Classic", "Warm Paper", "Academic", "Lecture", "Modern", "Minimal", "Bold", "Report"];

/** A choice known by its name alone. */
const named = (card: Pick<ThemeCard, "name" | "about" | "earlier">): ThemeChoice => ({ name: card.name, about: card.about, earlier: card.earlier, colors: null, sample: null });

let known: ThemeChoice[] | null = null;

/** The choices if they have been made already (the first time costs a deck for each theme); null before that. */
export const knownThemeChoices = (): ThemeChoice[] | null => known;

/** The themes by name alone, which costs nothing: for a card to be drawn at once, and its drawing to follow. */
export function themeNames(): ThemeChoice[] {
  try {
    const cards = new Map(themeCards().map((card) => [card.name, card]));
    return builtInThemes().map((name) => named(cards.get(name) ?? { name, about: "", earlier: false }));
  } catch {
    // The engine is not loaded (a page that has not opened a deck).
    return FALLBACK.map((name) => named({ name, about: "", earlier: false }));
  }
}

/** The built-in themes, in the order the engine lists them, each with its palette and a sample deck. They are made once, from a deck in each theme. */
export function themeChoices(): ThemeChoice[] {
  if (known) return known;
  try {
    known = themeNames().map((choice) => {
      const engine = DeckEngine.create("Your title", choice.name, 1, { examples: true });
      const sample = engine.deck;
      engine.dispose();
      return { ...choice, colors: sample.theme.colors, sample };
    });
    return known;
  } catch {
    return themeNames();
  }
}

/**
 * Whether a deck's theme is this one. A deck made before the designs carries a theme of the same name with another look
 * (nothing in it says its parts are calm), and may still be given today's.
 */
export const isChosen = (choice: ThemeChoice, theme: Theme): boolean => choice.name === theme.name && (choice.earlier || theme.parts === "calm");

/** The themes as a gallery groups them: today's designs, then the ones kept from earlier versions. */
export const themeGroups = (choices: readonly ThemeChoice[]): { label: string; choices: ThemeChoice[] }[] =>
  [
    { label: "Themes", choices: choices.filter((choice) => !choice.earlier) },
    { label: "Earlier designs", choices: choices.filter((choice) => choice.earlier) },
  ].filter((group) => group.choices.length > 0);
