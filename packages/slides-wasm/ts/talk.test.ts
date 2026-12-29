import { readFile } from "node:fs/promises";
import { beforeAll, describe, expect, it } from "vitest";

import { DeckEngine, TalkMaker, isSpoken, loadSlides, talkPlan } from "./index.ts";

beforeAll(async () => {
  await loadSlides(await readFile(new URL("../pkg/slides_wasm_bg.wasm", import.meta.url)));
});

const PAGE = "---\nlayout: talk\n---\n## One\n\n- a\n- b\n\nThis is a longer sentence, which is what one says while the slide stands there.\n\n## Two\n\n1. Ask\n2. Call\n3. Answer\n";

describe("a talk written in a page", () => {
  it("is planned and drawn, the notes with the slides", () => {
    const plan = talkPlan(PAGE, "A talk");
    expect(plan.map((slide) => [slide.heading, slide.kind, slide.section])).toEqual([
      ["A talk", "title", 0],
      ["One", "slide", 1],
      ["Two", "slide", 2],
    ]);
    const maker = TalkMaker.create("Classic");
    const slides = maker.slides(plan);
    expect(slides.map((slide) => slide.id)).toEqual(plan.map((slide) => slide.id));
    expect(slides[1]?.notes).toMatch(/^This is a longer/);
    expect(maker.deck("A talk").theme.name).toBe("Classic");
    expect(maker.looks(plan[2]!)[0]?.look).toBe("");
    maker.dispose();
  });

  it("makes a deck that opens and remembers its page", () => {
    const maker = TalkMaker.create("Light");
    const text = maker.text(talkPlan(PAGE, "A talk"), { page: "library/a-talk.md", title: "A talk" });
    maker.dispose();
    const engine = DeckEngine.open(text);
    expect(engine.deck.title).toBe("A talk");
    expect(engine.deck.slides[1]?.talk).toMatchObject({ page: "library/a-talk.md", section: "One", nth: 1, part: 0 });
    expect(engine.save()).toBe(text);
    engine.dispose();
  });

  it("tells what is said from what is shown", () => {
    expect(isSpoken("A short line")).toBe(false);
    expect(isSpoken("Today I want to show you how all of that works.")).toBe(true);
  });
});
