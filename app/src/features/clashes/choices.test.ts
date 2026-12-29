import { describe, expect, it } from "vitest";

import type { ClashPart, ClashView } from "../../lib/vault/sync-types";
import { answerOf, chooseAll, foldSame, leftIn, linesIn, placesOf, sameEverywhere, stillFit } from "./choices";

const view = (parts: ClashPart[], extra: Partial<ClashView> = {}): ClashView => ({ copy: "library/Plan (from other computer 2026-09-28 10-20).md", path: "library/Plan.md", title: "Plan", kind: "text", mineHash: "m", theirsHash: "t", parts, ...extra });
const field: ClashPart = { kind: "field", name: "status", mine: "open", theirs: "done", both: false };
const lines = (mine: string, theirs: string): ClashPart => ({ kind: "lines", mine, theirs });
const same = (n: number): ClashPart => ({ kind: "same", text: Array.from({ length: n }, (_, i) => `Line ${i}\n`).join("") });

describe("what is chosen for a page changed on two computers", () => {
  const page = view([field, same(4), lines("a\n", "b\n"), same(1), lines("a\n", "b\n")]);
  const places = placesOf(page);

  it("asks once for each place, also where the same difference is there twice", () => {
    expect(places).toHaveLength(3);
    expect(new Set(places.map((p) => p.key)).size).toBe(3);
  });

  it("has an answer, in the vault's order, only when every place has a choice", () => {
    const two = { [places[2]!.key]: "both", [places[1]!.key]: "theirs" } as const;
    expect(leftIn(places, two)).toBe(1);
    expect(answerOf(places, two)).toBeNull();
    expect(answerOf(places, { ...two, [places[0]!.key]: "mine" })).toEqual(["mine", "theirs", "both"]);
  });

  it("leaves a property open that cannot hold both values", () => {
    const all = chooseAll(places, {}, "both");
    expect(leftIn(places, all)).toBe(1);
    expect(sameEverywhere(places, all)).toBeNull();
    expect(sameEverywhere(places, chooseAll(places, all, "mine"))).toBe("mine");
    expect(leftIn(places, { ...all, [places[0]!.key]: "both" })).toBe(1);
  });

  it("keeps the choices that still fit when the page was read anew", () => {
    const all = chooseAll(places, {}, "theirs");
    const now = placesOf(view([field, same(9), lines("a\n", "c\n"), lines("a\n", "b\n")]));
    const kept = stillFit(now, all);
    expect(now.map((p) => kept[p.key])).toEqual(["theirs", undefined, "theirs"]);
    expect(Object.keys(kept)).toHaveLength(2);
  });

  it("asks once for a whole file, and anew when one of the two changed", () => {
    const file = view([], { kind: "file" });
    const chosen = chooseAll(placesOf(file), {}, "both");
    expect(answerOf(placesOf(file), chosen)).toEqual(["both"]);
    expect(leftIn(placesOf({ ...file, theirsHash: "t2" }), chosen)).toBe(1);
  });

  it("folds long equal stretches and keeps the lines around a place", () => {
    const long = view([same(20), lines("a\n", ""), same(3)]);
    const pieces = foldSame(linesIn(long, placesOf(long)));
    expect(pieces[0]).toEqual({ fold: true, start: 0, count: 18 });
    // Two lines before, the place, and the three after it: one line is not worth a fold.
    expect(pieces).toHaveLength(1 + 2 + 1 + 3);
  });
});
