// The preview's search for slides answers as the app's does: words of every kind, what a slide has, the same slide once.

import { describe, expect, it } from "vitest";

import { MemoryVault } from "./memory-vault";

const text = (words: string) => ({ paragraphs: [{ runs: [{ t: words }] }] });
const deck = (title: string, slides: unknown[]) => JSON.stringify({ format: "kasten-deck", formatVersion: 1, id: title, title, size: { w: 1280, h: 720 }, theme: {}, slides });
const slide = (id: string, words: string, more: unknown[] = []) => ({ id, elements: [{ id: `${id}-t`, type: "text", placeholder: "title", x: 0, y: 0, w: 1, h: 1, text: text(words) }, ...more] });

const vault = () =>
  new MemoryVault({
    "projects/kilns/a.deck": deck("Alpha", [slide("s-1", "Growth", [{ id: "c", type: "chart", title: "Turnover", series: [] }]), slide("s-2", "Costs")]),
    "library/b.deck": deck("Beta", [slide("s-9", "Costs")]),
  });

describe("searchSlides in the preview", () => {
  it("finds a chart by its title and says what the slide has", async () => {
    const found = await vault().searchSlides({ query: "turnover" });
    expect(found.decks.map((d) => [d.path, d.slides.map((s) => [s.id, s.number, s.has])])).toEqual([["projects/kilns/a.deck", [["s-1", 1, ["chart"]]]]]);
  });

  it("folds the same slide of two decks into one, and names the other", async () => {
    const found = await vault().searchSlides({ query: "costs" });
    expect(found.total).toBe(1);
    expect(found.decks).toHaveLength(1);
    const [hit] = found.decks[0]!.slides;
    expect(new Set([found.decks[0]!.path, ...hit!.copies.map((c) => c.path)])).toEqual(new Set(["projects/kilns/a.deck", "library/b.deck"]));
  });

  it("keeps to a project and to what is asked for", async () => {
    expect((await vault().searchSlides({ query: "", project: "kilns" })).total).toBe(2);
    expect((await vault().searchSlides({ query: "", except: "library/b.deck" })).decks.map((d) => d.path)).toEqual(["projects/kilns/a.deck"]);
    expect((await vault().searchSlides({ query: "", has: ["chart"] })).total).toBe(1);
  });
});
