import { describe, expect, it } from "vitest";

import { blocksOf } from "../changes/blocks";
import { withPart } from "./part";

/** Puts the block of `then` that says `words` back into `now`. */
const back = (now: string, then: string, words: string) => withPart(now, then, blocksOf(then).findIndex((b) => b.src.includes(words)));

describe("one part of an earlier version, put back", () => {
  it("takes the place of what became of it, and leaves every other byte", () => {
    const then = "# Plan\n\nWe meet on Monday at nine.\n\nBring the map.\n";
    const now = "# Plan  \n\n\n\nWe meet on Friday at nine.\n\n%% mine %%\n\nBring the big map.";
    expect(back(now, then, "Monday")).toBe("# Plan  \n\n\n\nWe meet on Monday at nine.\n\n%% mine %%\n\nBring the big map.");
  });

  it("goes after the block it followed when it is gone, alone of all that went", () => {
    const then = "One stays.\n\nTwo went away.\n\nThree went as well.\n\nFour stays.\n";
    const now = "One stays.\n\n\nFour stays.\n\nFive is new.\n";
    expect(back(now, then, "Three")).toBe("One stays.\n\nThree went as well.\n\n\nFour stays.\n\nFive is new.\n");
    expect(back(now, then, "Two")).toBe("One stays.\n\nTwo went away.\n\n\nFour stays.\n\nFive is new.\n");
  });

  it("stays a block of its own", () => {
    expect(back("# Head\nText\n", "# Head\n\nA note on it.\n\nText\n", "note")).toBe("# Head\n\nA note on it.\n\nText\n");
    expect(back("- a\n- c\n", "- a\n- b\n- c\n", "b")).toBe("- a\n- b\n- c\n");
    expect(back("- a\n- c\n", "- a\n\nBetween the two.\n\n- c\n", "Between")).toBe("- a\n\nBetween the two.\n\n- c\n");
  });

  it("is written with the page's own line ends", () => {
    expect(back("One.\r\n\r\nThree.\r\n", "One.\n\nTwo\nlines here.\n\nThree.\n", "Two")).toBe("One.\r\n\r\nTwo\r\nlines here.\r\n\r\nThree.\r\n");
  });

  it("goes over what followed it when nothing before it is left, else to the end", () => {
    expect(back("Second.\n", "The very first words.\n\nSecond.\n", "first")).toBe("The very first words.\n\nSecond.\n");
    expect(back("Now all of it is something else entirely\n\nAnd two of them\n\nthree\n", "Old words\n", "Old")).toBe("Now all of it is something else entirely\n\nAnd two of them\n\nthree\n\nOld words\n");
    expect(back("", "Old words", "Old")).toBe("Old words\n");
  });

  it("goes back to where it stood when it only moved", () => {
    const [a, b, c] = ["The first paragraph.", "The second paragraph here.", "And a third one to end."];
    expect(back(`${b}\n\n${c}\n\n\n${a}\n`, `${a}\n\n${b}\n\n${c}\n`, "first")).toContain(`${a}\n\n${b}\n\n${c}`);
  });

  it("has nothing to do for a part that is in the page", () => {
    expect(back("One.\n\nTwo.\n", "One.\n\nOther.\n", "One")).toBeNull();
    expect(withPart("One.\n", "One.\n", 5)).toBeNull();
  });
});
