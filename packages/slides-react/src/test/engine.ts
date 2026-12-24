// A real deck for tests: made by the WebAssembly build of slides-core, so a
// test draws what the editor would draw.

import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, type Theme, loadSlides } from "@kasten-slides/wasm";

let loaded: Promise<void> | null = null;

/** A new deck with a title slide, in the named theme (Light, Dark, Serif or Lecture). */
export async function newDeck(title = "Test deck", theme = "Light"): Promise<DeckEngine> {
  loaded ??= readFile(join(import.meta.dirname, "../../../slides-wasm/pkg/slides_wasm_bg.wasm")).then((bytes) => loadSlides(bytes));
  await loaded;
  return DeckEngine.create(title, theme, 1);
}

/**
 * The theme a deck made with an earlier version carries, `Light` or `Dark`. Such a deck keeps its look for good, so what
 * is drawn from these numbers may not change, whatever the designs of a new deck look like.
 */
export function earlierTheme(name: "Light" | "Dark"): Theme {
  const all = JSON.parse(readFileSync(join(import.meta.dirname, "earlier-themes.json"), "utf8")) as Record<string, Theme>;
  return all[name]!;
}

/** A new deck with a title slide, as an earlier version made it. */
export async function earlierDeck(title = "Test deck", theme: "Light" | "Dark" = "Light"): Promise<DeckEngine> {
  const engine = await newDeck(title, theme);
  return DeckEngine.open(JSON.stringify({ ...engine.deck, theme: earlierTheme(theme) }), 1);
}
