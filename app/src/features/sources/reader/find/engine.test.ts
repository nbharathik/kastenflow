import type { TextContent } from "pdfjs-dist/types/src/display/api";
import { describe, expect, it, vi } from "vitest";

import { wordsOf } from "../../pdf/words";
import { firstMatch, fold, knownText, matchBoxes, matchesIn, needlesOf, placeOf, search, stepFrom, type Findings } from "./engine";

const content = (...lines: string[]) =>
  ({
    items: lines.map((str, i) => ({ str, dir: "ltr", width: str.length * 5, height: 10, transform: [10, 0, 0, 10, 72, 700 - 14 * i], fontName: "f", hasEOL: i < lines.length - 1 })),
    styles: {},
    lang: null,
  }) as unknown as TextContent;

function book(...pages: (string[] | null)[]) {
  const getPage = vi.fn(async (n: number) => ({
    getTextContent: async () => {
      const lines = pages[n - 1];
      if (!lines) throw new Error("broken page");
      return content(...lines);
    },
  }));
  return { doc: { numPages: pages.length, getPage } as never, getPage };
}

async function find(doc: never, query: string, from = 1) {
  const news: Findings[] = [];
  await search(doc, needlesOf(query), from, (f) => news.push(f), new AbortController().signal);
  return { news, last: news.at(-1)! };
}

describe("comparing words", () => {
  it("makes nothing of capitals, accents, ligatures, quotes and dashes", () => {
    expect(fold("Éclair")).toBe("eclair");
    expect(fold("ﬁnd")).toBe("find");
    expect(fold("“don’t” – well")).toBe('"don\'t" - well');
  });

  it("matches case and whole words when asked", async () => {
    const both = { matchCase: true, wholeWord: true };
    expect(fold("Éclair", true)).toBe("Eclair");
    const text = "A note, notes and Notes; footnote. NOTE";
    expect(matchesIn(fold(text), needlesOf("note"))).toHaveLength(5);
    expect(matchesIn(fold(text), needlesOf("note"), { matchCase: false, wholeWord: true }).map((m) => m.start)).toEqual([2, 35]);
    expect(matchesIn(fold(text, true), needlesOf("Note", both), both)).toEqual([]);
    expect(matchBoxes(wordsOf(content(text)), needlesOf("NOTE", both), both)).toHaveLength(1);
    const { doc } = book(["a Note"], ["a note, noted"]);
    const news: Findings[] = [];
    await search(doc, needlesOf("note", both), 1, (f) => news.push(f), new AbortController().signal, both);
    expect([...news.at(-1)!.counts]).toEqual([0, 1]);
    expect(firstMatch(doc, news.at(-1)!, needlesOf("note", both), { page: 1, offset: 0 }, both)).toEqual({ page: 2, index: 0 });
  });

  it("finds a hyphenated word that a line's end joined", () => {
    expect(needlesOf("Well-Known")).toEqual(["well-known", "wellknown"]);
    expect(matchesIn("a wellknown and a well-known one", needlesOf("well-known")).map((m) => m.start)).toEqual([2, 18]);
    expect(needlesOf("  ")).toEqual([]);
  });

  it("gives each match its boxes, over a line's end and in a split word", () => {
    const words = wordsOf(content("a note is worth", "most when it is re-", "read"));
    expect(matchBoxes(words, needlesOf("worth most"))).toEqual([
      [
        expect.arrayContaining([697.8, 707.8]),
        expect.arrayContaining([72, 683.8, 693.8]),
      ],
    ]);
    expect(matchBoxes(words, needlesOf("reread"))[0]).toHaveLength(2);
    expect(matchBoxes(words, needlesOf("NÖTE"))).toHaveLength(1);
  });
});

describe("a search", () => {
  it("counts every page's matches, from the page in view on and round", async () => {
    const { doc, getPage } = book(["one note"], ["nothing"], ["a note, a note"], ["note"]);
    const { news, last } = await find(doc, "note", 3);
    // The first news has the page in view alone.
    expect([...news[0]!.counts]).toEqual([-1, -1, 2, -1]);
    expect(news[0]!.done).toBe(false);
    expect([...last.counts]).toEqual([1, 0, 2, 1]);
    expect(last).toMatchObject({ total: 4, done: true, failed: 0, empty: false });
    expect(getPage.mock.calls[0]).toEqual([3]);
    // A second search reads nothing again.
    getPage.mockClear();
    expect((await find(doc, "nothing")).last.total).toBe(1);
    expect(getPage).not.toHaveBeenCalled();
    expect(knownText(doc, 1)).toBe("one note");
  });

  it("goes from match to match and round", async () => {
    const { doc } = book(["one note"], ["nothing"], ["a note, a note"], ["note"]);
    const { last } = await find(doc, "note");
    const needles = needlesOf("note");
    let at = firstMatch(doc, last, needles, { page: 3, offset: 4 })!;
    expect(at).toEqual({ page: 3, index: 1 });
    expect(placeOf(last, at)).toBe(3);
    at = stepFrom(last, at, 1)!;
    expect(at).toEqual({ page: 4, index: 0 });
    at = stepFrom(last, at, 1)!;
    expect(at).toEqual({ page: 1, index: 0 });
    expect(stepFrom(last, at, -1)).toEqual({ page: 4, index: 0 });
    expect(firstMatch(doc, last, needles, { page: 2, offset: 0 })).toEqual({ page: 3, index: 0 });
  });

  it("does not jump over pages still to be read", async () => {
    const { doc } = book(["note"], ["x"], ["note"]);
    const { news } = await find(doc, "note");
    expect(stepFrom(news[0]!, { page: 1, index: 0 }, 1)).toBeNull();
    expect(firstMatch(doc, news[0]!, needlesOf("note"), { page: 2, offset: 0 })).toBeNull();
  });

  it("says when there is no text, and does not call a page it could not read empty", async () => {
    expect((await find(book([], [""]).doc, "note")).last).toMatchObject({ total: 0, empty: true });
    expect((await find(book(["a note"], null).doc, "note")).last).toMatchObject({ total: 1, failed: 1, empty: false });
  });

  it("stops when it is given up", async () => {
    const { doc, getPage } = book(...Array.from({ length: 60 }, () => ["note"]));
    const stop = new AbortController();
    await search(doc, ["note"], 1, () => stop.abort(), stop.signal);
    expect(getPage.mock.calls.length).toBeLessThan(10);
  });
});
