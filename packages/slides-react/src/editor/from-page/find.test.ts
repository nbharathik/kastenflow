import { beforeAll, describe, expect, it } from "vitest";

import { loadEngine } from "../../test/engine.ts";
import { wordDiff } from "./diff.ts";
import { findBlocks, placeOf } from "./find.ts";

beforeAll(loadEngine);

const PAGE = "# Plan\n\nThe first point is about cost.\n\n## Cost\n\n- rent and heating\n- people\n- travel\n\nSame words.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |\n\nSame words.\n";

describe("finding blocks of a page again", () => {
  it("finds them where they still say the same, whatever marks the page writes it with", () => {
    expect(findBlocks(PAGE, "* rent and heating\n* people\n* travel")).toMatchObject({ state: "same", at: 3 });
    expect(findBlocks(`New first.\n\n${PAGE}`, "The first point is about cost.", 1)).toMatchObject({ state: "same", at: 2 });
  });

  it("takes the nearest of two that say the same", () => {
    expect(findBlocks(PAGE, "Same words.", 8)).toMatchObject({ state: "same", at: 8 });
    expect(findBlocks(PAGE, "Same words.", 5)).toMatchObject({ state: "same", at: 6 });
  });

  it("takes the most alike of the same kind when the words are gone", () => {
    expect(findBlocks(PAGE, "The first point is about money.", 1)).toMatchObject({ state: "changed", markdown: "The first point is about cost." });
    expect(findBlocks(PAGE, "| a | b |\n|---|---|\n| 1 | 9 |\n| 3 | 4 |", 7)).toMatchObject({ state: "changed", markdown: "| a | b |\n|---|---|\n| 1 | 2 |\n| 3 | 4 |" });
  });

  it("says plainly when nothing is like it", () => {
    expect(findBlocks(PAGE, "Quite another thing entirely, never said.", 1)).toMatchObject({ state: "missing" });
    expect(findBlocks(PAGE, "$$\nx^2\n$$", 1)).toMatchObject({ state: "missing" });
  });

  it("follows a part of a list and of a paragraph without what stands beside it", () => {
    expect(placeOf(PAGE, "- people\n- travel")).toEqual({ at: 4, part: true, section: "Cost" });
    expect(findBlocks(PAGE.replace("- people", "- more people"), "- people\n- travel", 4, true)).toMatchObject({ state: "changed", markdown: "- more people\n- travel", part: true });
    expect(placeOf(PAGE, "about cost")).toMatchObject({ at: 1, part: true });
  });
});

describe("two texts beside each other", () => {
  it("marks the words that the other does not have", () => {
    const { before, after } = wordDiff("The cost is ten.", "The cost is now twelve.");
    expect(before.filter((piece) => piece.changed).map((piece) => piece.text)).toEqual(["ten"]);
    expect(after.filter((piece) => piece.changed).map((piece) => piece.text)).toEqual(["now twelve"]);
  });
});
