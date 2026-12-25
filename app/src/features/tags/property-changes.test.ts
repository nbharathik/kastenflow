import { describe, expect, it } from "vitest";

import type { PropDef, PropertyEffect, PropertyReport } from "../../lib/vault/types";
import { changeOf, doneWords, lossesOf } from "./property-changes";

const def = (key: string, type = "select", options: string[] = []): PropDef => ({ key, type, options });
const effect = (over: Partial<PropertyEffect>): PropertyEffect => ({ key: "status", was: null, removed: false, typeWas: null, notes: 0, changed: 0, unfit: 0, examples: [], clashes: [], shared: 0, goneOptions: [], addedOptions: [], ...over });
const report = (properties: PropertyEffect[], defs: PropDef[], notes = 0): PropertyReport => ({ notes, properties, views: 0, formulas: 0, collections: [], projects: [], smartPages: [], schema: { name: "film", color: null, properties: defs, views: [], path: "tags/film.yaml" }, commit: null });

describe("what a change of properties is", () => {
  it("tells a new name from a property that goes and one that comes", () => {
    const change = changeOf([
      { was: def("status"), now: def("state") },
      { was: null, now: def("rating", "number") },
    ]);
    expect(change.renamed).toEqual([{ from: "status", to: "state" }]);
    expect(change.properties.map((p) => p.key)).toEqual(["state", "rating"]);
  });

  it("takes one changed option as a new name, and anything else as options going and coming", () => {
    const options = (was: string[], now: string[]) => changeOf([{ was: def("status", "select", was), now: def("status", "select", now) }]).options;
    expect(options(["Todo", "Done"], ["To do", "Done"])).toEqual([{ key: "status", from: "Todo", to: "To do" }]);
    expect(options(["Todo", "Done"], ["todo", "Done"])).toEqual([{ key: "status", from: "Todo", to: "todo" }]);
    expect(options(["Todo", "Done"], ["Done", "Todo"])).toEqual([]);
    expect(options(["Todo", "Done"], ["Done"])).toEqual([]);
    expect(options(["Todo", "Done"], ["Open", "Closed"])).toEqual([]);
  });
});

describe("what a change of properties says", () => {
  it("names what cannot be kept, with an example, and nothing when all is kept", () => {
    const wrong = report([effect({ key: "stars", typeWas: "text", notes: 3, changed: 2, unfit: 1, examples: [{ path: "a.md", title: "Heat", value: "good" }] })], [def("stars", "number")]);
    expect(lossesOf(wrong)).toEqual(["stars: 1 note of 3 has a value that cannot be a number, such as “good” in Heat. It stays in the note as it is written."]);
    expect(lossesOf(report([effect({ was: "state", changed: 3 })], [def("status")]))).toEqual([]);
  });

  it("says how many notes it touched", () => {
    const words = (e: Partial<PropertyEffect>) => doneWords("film", { properties: [] }, report([effect(e)], [def("status")]));
    expect(words({ was: "state", changed: 12 })).toBe("Renamed “state” to “status” in 12 notes");
    expect(words({ removed: true, notes: 1 })).toBe("Removed “status”. The note that has a value for it keeps it");
    expect(words({ goneOptions: [{ name: "Todo", notes: 2 }] })).toBe("Took “Todo” off status. The 2 notes that have it keep it");
    expect(doneWords("film", { properties: [], options: [{ key: "status", from: "Todo", to: "To do" }] }, report([effect({ changed: 4 })], [def("status")]))).toBe("Renamed “Todo” to “To do” in 4 notes");
  });
});
