import type { Deck, Slide } from "@kasten-slides/wasm";
import { describe, expect, it } from "vitest";

import type { PreflightIssue } from "../editor/preflight/types.ts";
import { plainDeck } from "../render/testing/decks.ts";
import { troubleWords } from "./troubles.ts";

const slide = (id: string, extra: Partial<Slide> = {}): Slide => ({ id, layout: "blank", elements: [], ...extra });
const deck: Deck = { ...plainDeck([]).deck, slides: [slide("a"), slide("b", { hidden: true }), slide("c"), slide("d"), slide("e")] };
const issue = (rule: string, on: string | null, extra: Partial<PreflightIssue> = {}): PreflightIssue => ({ id: `${rule}-${on}`, severity: "warning", rule, slide: on, element: "x", message: "", ...extra });

describe("what is said to the person presenting", () => {
  it("names the slides by the numbers they have in the show", () => {
    expect(troubleWords([issue("missing-image", "c")], deck)).toBe("A picture is missing on slide 2.");
    expect(troubleWords([issue("missing-image", "e"), issue("missing-image", "a"), issue("missing-image", "a"), issue("missing-image", "c")], deck)).toBe("4 pictures are missing on slides 1, 2 and 4.");
    expect(troubleWords([issue("missing-page", "d", { about: "link" })], deck)).toBe("A link on slide 3 goes to a page that is gone.");
    expect(troubleWords([issue("missing-image", "a"), issue("missing-page", "c", { about: "link" }), issue("missing-page", "d", { about: "link" })], deck)).toBe("A picture is missing on slide 1. 2 links on slides 2 and 3 go to pages that are gone.");
  });

  it("says which animations wait for a click on Play or cannot be opened", () => {
    expect(troubleWords([issue("animation-unknown", "c")], deck)).toBe("An animation on slide 2 waits for a click on Play: this computer has not played it yet.");
    expect(troubleWords([issue("animation-unread", "a"), issue("animation-unknown", "b")], deck)).toBe("An animation on slide 1 cannot be opened.");
  });

  it("is nothing for what the audience does not meet: a hidden slide, the theme, a page an element was once made from, the still of a video", () => {
    expect(troubleWords([issue("missing-image", "b"), issue("missing-image", null), issue("missing-page", "a"), issue("missing-image", "a", { about: "still" })], deck)).toBeNull();
    expect(troubleWords([], deck)).toBeNull();
  });
});
