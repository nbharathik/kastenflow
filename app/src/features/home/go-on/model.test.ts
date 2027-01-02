import { describe, expect, it } from "vitest";

import type { BoardInfo, DeckInfo, NoteMeta } from "../../../lib/vault/types";
import type { Worked } from "../../workspace/worked";
import { FRESH_MS, goOnCards, MOST_CARDS, nextLine, readCard, type GoOnSources } from "./model";

const NOW = new Date(2026, 2, 10, 12).getTime();
const note = (path: string, title: string, over: Partial<NoteMeta> = {}) => ({ path, title, kind: "page", icon: null, excerpt: "", modified: 1, props: {}, tags: [], project: null, parent: null, id: null, ...over }) as unknown as NoteMeta;
const work = (path: string, over: Partial<Worked> = {}): Worked => ({ path, at: NOW - 1000, by: "wrote", days: [], ...over });
const from = (over: Partial<GoOnSources> = {}): GoOnSources => ({ notes: [], boards: [], decks: [], diagrams: [], pdfs: null, slideOf: () => null, pageOf: () => null, ...over });

describe("the cards of “Go on with”", () => {
  it("say where in it each was left", () => {
    const sources = from({
      notes: [note("library/a.md", "Paper")],
      decks: [{ path: "library/d.deck", title: "Talk", slides: 12, modified: 5 } as DeckInfo],
      boards: [{ path: "library/b.canvas", title: "Map", modified: 5 } as BoardInfo],
      slideOf: () => 3,
      pageOf: () => ({ page: 8, pages: 30 }),
    });
    const cards = goOnCards([work("library/a.md", { place: { caret: 1, scroll: 0, heading: "Methods" } }), work("library/d.deck"), work("sources/x.pdf"), work("library/b.canvas")], [], sources, NOW);
    expect(cards.map((c) => [c.title, c.where])).toEqual([["Paper", "Methods"], ["Talk", "Slide 4 of 12"], ["x", "Page 8 of 30"], ["Map", null]]);
  });

  it("leave out what is gone, set aside or long ago, and keep the pinned ones in front", () => {
    const notes = ["a", "b", "c", "d"].map((n) => note(`library/${n}.md`, n.toUpperCase()));
    const list = [work("library/a.md"), work("library/gone.md"), work("library/b.md", { aside: NOW }), work("library/c.md", { at: NOW - FRESH_MS - 1 }), work("library/d.md", { pinned: true, at: NOW - 2 * FRESH_MS })];
    expect(goOnCards(list, [], from({ notes }), NOW).map((c) => c.title)).toEqual(["D", "A"]);
  });

  it("leave out Home, which one goes on with by being there", () => {
    const notes = [note("library/home.md", "Home", { props: { home: true } }), note("library/a.md", "A")];
    expect(goOnCards([work("library/home.md"), work("library/a.md")], [], from({ notes }), NOW).map((c) => c.title)).toEqual(["A"]);
  });

  it("are what was opened last as long as no work is known, never more than fit", () => {
    const notes = Array.from({ length: 9 }, (_, i) => note(`library/${i}.md`, `N${i}`));
    const cards = goOnCards([], notes.map((n) => n.path), from({ notes }), NOW);
    expect(cards).toHaveLength(MOST_CARDS);
    expect(cards[0]!.at).toBeNull();
    // Everything put away: it stays empty.
    expect(goOnCards([work("library/1.md", { aside: NOW })], ["library/2.md"], from({ notes }), NOW)).toEqual([]);
  });

  it("are read back as they were kept, and nothing else is", () => {
    const [card] = goOnCards([work("library/a.md")], [], from({ notes: [note("library/a.md", "Paper")] }), NOW);
    expect(readCard(JSON.parse(JSON.stringify(card)))).toEqual(card);
    expect(readCard({ path: "library/a.md", kind: "deck", title: "x", icon: "", modified: 1 })).toBeNull();
  });
});

describe("what a page says comes next", () => {
  it("is the last line that begins with Next:", () => {
    expect(nextLine("Next: one\n\ntext\n- [ ] **Next:** ask Dana\n")).toBe("ask Dana");
    expect(nextLine("> next: read it")).toBe("read it");
    expect(nextLine("The next: nothing\nNextdoor: no\nNext:\n")).toBeNull();
  });
});
