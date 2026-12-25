// The person writing always wins: what touches the block they write in is
// held back, what clashes with unsaved words is kept apart, nothing typed is
// lost, and taking a change back gives the bytes from before it.

import { describe, expect, it } from "vitest";

import { arrive } from "./arrive";
import { without, type Step } from "./store";

const BASE = "One here\n\nTwo here\n\nThree here\n";
const at = (text: string, words: string) => ({ from: text.indexOf(words), to: text.indexOf(words) + words.length });

describe("a change that arrives", () => {
  it("goes in whole when nobody writes", () => {
    const theirs = "One new\n\nTwo here\n\nThree new\n";
    expect(arrive({ base: BASE, mine: BASE, theirs, writing: null })).toEqual({ shown: theirs, whole: theirs, clash: null });
  });

  it("waits for the block being written in, and only there", () => {
    const theirs = "One new\n\nTwo new\n\nThree here\n\nFour\n";
    const got = arrive({ base: BASE, mine: BASE, theirs, writing: at(BASE, "Two here") });
    expect(got).toEqual({ shown: "One new\n\nTwo here\n\nThree here\n\nFour\n", whole: theirs, clash: null });
  });

  it("does not take away the block being written in", () => {
    const got = arrive({ base: BASE, mine: BASE, theirs: "One here\n\nThree here\n", writing: at(BASE, "Two here") });
    expect(got.shown).toBe(BASE);
  });

  it("keeps words not saved yet, and puts what clashes with them apart", () => {
    const mine = BASE.replace("Two here", "Two mine");
    const got = arrive({ base: BASE, mine, theirs: "One new\n\nTwo theirs\n\nThree here\n", writing: at(mine, "Two mine") });
    expect(got.shown).toBe("One new\n\nTwo mine\n\nThree here\n");
    expect(got.whole).toBe(got.shown);
    expect(got.clash).toContain("Two theirs");
  });
});

describe("taking back what came", () => {
  it("gives the bytes from before, with what was typed since", () => {
    const steps: Step[] = [
      { before: BASE, after: "One new\n\nTwo here\n\nThree here\n" },
      { before: "One new\n\nTwo typed\n\nThree here\n", after: "One new\n\nTwo typed\n\nThree here\n\n* added\n" },
    ];
    expect(without(steps[1]!.after, steps)).toBe("One here\n\nTwo typed\n\nThree here\n");
    expect(without(steps[0]!.after, steps.slice(0, 1))).toBe(BASE);
  });
});

describe("a link that follows a rename", () => {
  it("is joined with the words typed in its line", () => {
    const got = arrive({ base: "See [[Alpha]] for more\n", mine: "See [[Alpha]] for more, typed\n", theirs: "See [[Gamma]] for more\n", writing: null });
    expect(got).toEqual({ shown: "See [[Gamma]] for more, typed\n", whole: "See [[Gamma]] for more, typed\n", clash: null });
  });
});
