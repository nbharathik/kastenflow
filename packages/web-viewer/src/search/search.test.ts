import { describe, expect, it } from "vitest";

import { SearchIndex } from "./index";
import { parseQuery, snippet, titleBonus } from "./query";
import { nearly, wordsOf } from "./words";

const doc = (path: string, title: string, body = "", headings: string[] = []) => ({ path, title, body, headings });
const filled = () => {
  const index = new SearchIndex();
  index.add(doc("a", "Harbour walk", "We saw the lighthouse at dusk"));
  index.add(doc("b", "Trip plan", "Walk to the harbour, then the market", ["Lighthouse tour"]));
  index.add(doc("c", "Zürich", "Die Straße am See. 東京都の天気"));
  return index;
};
const paths = (index: SearchIndex, query: string) => index.search(query).map((hit) => hit.path);

describe("search", () => {
  it("needs every word, takes a word's start, and puts titles and headings first", () => {
    for (const index of [filled(), SearchIndex.from(filled().save())!]) {
      expect(paths(index, "harbour")).toEqual(["a", "b"]);
      expect(paths(index, "lighth")).toEqual(["b", "a"]);
      expect(paths(index, "harbour mark")).toEqual(["b"]);
      expect(paths(index, "harbour nothing")).toEqual([]);
      expect(paths(index, "zurich STRASSE")).toEqual(["c"]);
      expect(paths(index, "京都")).toEqual(["c"]);
    }
  });

  it("forgives a slip of the finger", () => {
    const index = filled();
    expect(paths(index, "harbuor")).toEqual(["a", "b"]);
    expect(paths(index, "lihgthouse")).toEqual(["b", "a"]);
    expect(paths(index, "wak")).toEqual([]);
    expect([nearly("walk", "wall", 1), nearly("walk", "wine", 1), nearly("planing", "planning tools", 1)]).toEqual([true, false, true]);
  });

  it("follows a note that changes, moves or goes", () => {
    const index = SearchIndex.from(filled().save())!;
    index.add(doc("a", "Station", "Trains"));
    index.remove("b");
    for (const same of [index, SearchIndex.from(index.save())!]) {
      expect(paths(same, "harbour")).toEqual([]);
      expect(paths(same, "station")).toEqual(["a"]);
      expect(same.size).toBe(2);
    }
  });

  it("holds ten thousand notes in a few megabytes and answers at once", () => {
    const vocabulary = Array.from({ length: 30_000 }, (_, i) => `w${(i * 7919).toString(36)}`);
    const index = new SearchIndex();
    let seed = 1;
    const next = () => (seed = (seed * 48271) % 2147483647);
    for (let i = 0; i < 10_000; i++) index.add(doc(`n${i}`, `Note ${i}`, Array.from({ length: 80 }, () => vocabulary[Math.floor((next() / 2147483647) ** 2 * 30_000)]).join(" ")));
    const saved = index.save();
    expect(saved.posts.byteLength + saved.starts.byteLength + saved.words.length).toBeLessThan(8_000_000);
    const started = performance.now();
    for (const query of ["note 77", "w", vocabulary[3]!, "nohting"]) index.search(query);
    expect(performance.now() - started).toBeLessThan(4000);
    expect(index.search("note 777")[0]!.path).toBe("n777");
  }, 60_000);
});

it("reads the app's filters", () => {
  expect(parseQuery('budget #trip project:"Photo organiser" type:journal tag:food')).toEqual({ words: "budget", tags: ["trip", "food"], projects: ["photo organiser"], types: ["journal"] });
  expect(wordsOf("It's 10:30")).toEqual(["it", "s", "10", "30"]);
  expect(titleBonus("Trip plan", "trip plan")).toBeGreaterThan(titleBonus("Trip planning", "trip plan"));
});

it("shows the place that was found, marked", () => {
  const text = `${"Before it all. ".repeat(20)}We met at the Straße by the harbour. ${"After. ".repeat(40)}`;
  const pieces = snippet(text, "harb strasse");
  expect(pieces.filter((p) => p.found).map((p) => p.text)).toEqual(["Straße", "harb"]);
  expect(pieces.map((p) => p.text).join("").length).toBeLessThan(170);
  expect(snippet("Nothing here", "zebra")).toEqual([{ text: "Nothing here", found: false }]);
});
