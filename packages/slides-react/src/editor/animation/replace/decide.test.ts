// @vitest-environment node
import type { Element } from "@kasten-slides/wasm";
import { afterEach, describe, expect, it } from "vitest";

import { REPLACES_KEY } from "../../../animation/undecided.ts";
import { newDeck } from "../../../test/engine.ts";
import { MemoryHost } from "../../memory-host.ts";
import { EditorSession } from "../../session/session.ts";
import { keepAnimation, keepOriginal } from "./decide.ts";
import { setLook } from "./look.ts";

let session: EditorSession | null = null;
afterEach(() => {
  void session?.dispose();
  session = null;
});

const text = (id: string, x: number, extra: object = {}): Element => ({ type: "text", id, x, y: 100, w: 160, h: 60, text: { paragraphs: [{ runs: [{ t: `Words of ${id}` }] }] }, ...extra }) as Element;
const moving = (id: string, replaces: string[], steps: number[] = []): Element => ({ type: "image", id, x: 60, y: 100, w: 400, h: 200, src: `assets/${id}.animation.svg`, animation: { steps }, [REPLACES_KEY]: replaces }) as unknown as Element;

/** A slide with these elements, in a session as the editor has it, and what was refused. */
async function on(elements: Element[], marked: string[] = []): Promise<{ s: EditorSession; errors: string[] }> {
  const engine = await newDeck("Decide");
  engine.apply("add_slide", { layout: "blank" });
  const errors: string[] = [];
  const s = new EditorSession(engine, new MemoryHost(), { saveDelay: 60_000, onError: (message) => errors.push(message) });
  session = s;
  s.goTo(engine.deck.slides[1]!.id);
  s.elements.insert(elements);
  if (marked.length > 0) {
    const deck = JSON.parse(s.core.save());
    deck.slides[1]["x-agent"] = [{ at: 1, by: "claude-code", ids: marked }];
    s.load(JSON.stringify(deck));
  }
  return { s, errors };
}
const ids = (s: EditorSession): string[] => s.slide.elements.map((e) => e.id);

describe("deciding", () => {
  it("keeps the animation: the originals go in one step, and undo brings every word back", async () => {
    const { s, errors } = await on([text("a", 60), text("b", 260), text("other", 600), moving("m", ["a", "b"], [0, 1, 2])]);
    const before = s.core.save();
    keepAnimation(s, "m");
    expect(errors).toEqual([]);
    expect(ids(s)).toEqual(["other", "m"]);
    expect(s.slide.elements.at(-1)).not.toHaveProperty(REPLACES_KEY);
    expect(s.state.selection).toEqual(["m"]);
    expect(s.slide.steps).toBe(2);
    s.undo();
    expect(JSON.parse(s.core.save()).slides).toEqual(JSON.parse(before).slides);
  });

  it("keeps the original: the animation goes with the clicks only it needed, and undo brings it back", async () => {
    const { s, errors } = await on([text("a", 60), moving("m", ["a"], [0, 1, 2])]);
    const before = s.core.save();
    expect(s.slide.steps).toBe(2);
    keepOriginal(s, "m");
    expect(errors).toEqual([]);
    expect(ids(s)).toEqual(["a"]);
    expect(s.slide.steps ?? 0).toBe(0);
    s.undo();
    expect(JSON.parse(s.core.save()).slides).toEqual(JSON.parse(before).slides);
  });

  it("keeps one of two made of the same thing", async () => {
    const { s } = await on([text("a", 60), moving("m", ["a"]), moving("n", ["a"])]);
    keepAnimation(s, "n");
    expect(ids(s)).toEqual(["n"]);
    s.undo();
    expect(ids(s)).toEqual(["a", "m", "n"]);
  });

  it("does nothing for an animation that waits for nothing", async () => {
    const { s } = await on([text("a", 60), moving("m", ["gone"])]);
    keepAnimation(s, "m");
    keepOriginal(s, "m");
    expect(ids(s)).toEqual(["a", "m"]);
  });
});

describe("accepting the assistant's work", () => {
  it("accepts all: animations that wait are kept and the marks come off, in one step", async () => {
    const { s, errors } = await on([text("a", 60), text("t", 600), moving("m", ["a"])], ["t", "m"]);
    expect(s.marks.pending).toBe(2);
    const before = s.core.save();
    expect(s.marks.acceptAll()).toBe(2);
    expect(errors).toEqual([]);
    expect(ids(s)).toEqual(["t", "m"]);
    expect(s.marks.pending).toBe(0);
    s.undo();
    expect(JSON.parse(s.core.save()).slides).toEqual(JSON.parse(before).slides);
  });

  it("accepts what is picked only, and counts an animation without a mark", async () => {
    const { s, errors } = await on([text("a", 60), text("t", 600), moving("m", ["a"])], ["t"]);
    expect(s.marks.pending).toBe(2);
    expect(s.marks.accept(["m"])).toBe(1);
    expect(errors).toEqual([]);
    expect(ids(s)).toEqual(["t", "m"]);
    expect(s.marks.pending).toBe(1);
  });
});

describe("looking at either", () => {
  it("lets the person pick only what is seen, and changes nothing in the deck", async () => {
    const { s } = await on([text("a", 60), text("other", 600), moving("m", ["a"])]);
    const { revision } = s.state;
    s.selectAll();
    expect(s.state.selection).toEqual(["other", "m"]);
    setLook(s, "m", "original");
    s.selectAll();
    expect(s.state.selection).toEqual(["a", "other"]);
    expect(s.scope).toBe(s.scope);
    expect(s.state.revision).toBe(revision);
  });
});
