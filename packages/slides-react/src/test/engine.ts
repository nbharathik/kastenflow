// A real deck for tests: made by the WebAssembly build of slides-core, so a
// test draws what the editor would draw.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides } from "@kasten-slides/wasm";

let loaded: Promise<void> | null = null;

/** Loads the engine: for a test of a view that would load it itself, in a page, before it draws. */
export function loadEngine(): Promise<void> {
  loaded ??= readFile(join(import.meta.dirname, "../../../slides-wasm/pkg/slides_wasm_bg.wasm")).then((bytes) => loadSlides(bytes));
  return loaded;
}

/** A new deck with a title slide, in the named theme (Light, Dark, Serif or Lecture). */
export async function newDeck(title = "Test deck", theme = "Light"): Promise<DeckEngine> {
  await loadEngine();
  return DeckEngine.create(title, theme, 1);
}
