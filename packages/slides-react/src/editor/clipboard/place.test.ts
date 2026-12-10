// Where a copy or select all is meant: words picked in the right dock (the assistant, the deck notes) are the person's to copy.

import { afterEach, describe, expect, it } from "vitest";

import { openDeck } from "../filmstrip/test-support.ts";
import { placeOf } from "./place.ts";

afterEach(() => {
  document.body.replaceChildren();
  window.getSelection()?.removeAllRanges();
});

function dockWithWords(): HTMLElement {
  const dock = document.body.appendChild(document.createElement("aside"));
  dock.className = "ks-dock";
  const words = dock.appendChild(document.createElement("p"));
  words.textContent = "An answer from the assistant";
  const range = document.createRange();
  range.selectNodeContents(words);
  window.getSelection()?.removeAllRanges();
  window.getSelection()?.addRange(range);
  return words;
}

describe("placeOf in the right dock", () => {
  it("is the dock's own when words are picked there, even with a slide element selected", async () => {
    const { ui, session } = await openDeck({ slides: 1 });
    const words = dockWithWords();
    expect(placeOf(words, ui, session)).toBe("own");
  });

  it("is the slide's when nothing is picked in the dock", async () => {
    const { ui, session } = await openDeck({ slides: 1 });
    const words = dockWithWords();
    window.getSelection()?.removeAllRanges();
    expect(placeOf(words, ui, session)).toBe("elements");
  });
});
