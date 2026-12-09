import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";

import { DeckEngine, loadSlides } from "./index.ts";

beforeAll(async () => {
  await loadSlides(await readFile(new URL("../pkg/slides_wasm_bg.wasm", import.meta.url)));
});

/** A deck of a cover and three slides. */
function threeSlides(): DeckEngine {
  const engine = DeckEngine.create("Talk", "Light", 3);
  for (const title of ["one", "two", "three"]) engine.apply("add_slide", { layout: "title-body", content: { title } });
  return engine;
}

describe("archived slides in the engine", () => {
  it("keeps the deck the editor holds in step with the engine's, through archive, restore, undo and redo", () => {
    const engine = threeSlides();
    const [, one, two] = engine.deck.slides.map((s) => s.id) as [string, string, string];
    engine.apply("set_slide_flags", { ids: [two], archived: true });
    expect(engine.deck.slides.map((s) => s.id)).not.toContain(two);
    expect(engine.deck.archive?.map((a) => [a.slide.id, a.after])).toEqual([[two, one]]);
    // The deck the editor keeps by applying changes is the deck the engine saved.
    expect(JSON.parse(engine.save()).archive.map((a: { slide: { id: string } }) => a.slide.id)).toEqual([two]);

    engine.apply("set_slide_flags", { ids: [two], archived: false });
    expect(engine.deck.archive).toBeUndefined();
    expect(engine.deck.slides.map((s) => s.id)).toContain(two);

    engine.undo();
    expect(engine.deck.archive).toHaveLength(1);
    engine.redo();
    expect(engine.deck.archive).toBeUndefined();
    expect(JSON.parse(engine.save()).archive).toBeUndefined();
  });

  it("brings the archive along when a whole version is put in place, and puts one slide back from an older version", () => {
    const engine = threeSlides();
    const older = structuredClone(engine.deck);
    const [, , two] = engine.deck.slides.map((s) => s.id) as [string, string, string];
    engine.apply("set_slide_flags", { ids: [two], archived: true });
    engine.apply("replace_deck", { deck: older });
    expect(engine.deck.archive).toBeUndefined();
    expect(engine.deck.slides.map((s) => s.id)).toContain(two);

    const slide = structuredClone(engine.deck.slides[1]!);
    engine.apply("set_notes", { slide: slide.id, notes: "changed" });
    engine.apply("put_slide", { slide });
    expect(engine.deck.slides[1]?.notes ?? "").toBe("");
  });
});
