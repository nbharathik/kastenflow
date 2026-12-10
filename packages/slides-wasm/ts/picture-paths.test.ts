import { describe, expect, it } from "vitest";

import type { Deck } from "./generated/index.ts";
import { picturePaths } from "./export.ts";

/** A deck as far as `picturePaths` reads it: slides, and the archive of slides put aside. */
const deckOf = (parts: Record<string, unknown>): Deck => ({ title: "t", slides: [], ...parts }) as unknown as Deck;

describe("the pictures a deck names", () => {
  it("leaves out the slides put aside in the archive: they are not exported or shown", () => {
    const deck = deckOf({
      slides: [{ id: "a", elements: [{ type: "image", id: "i1", src: "assets/one.png" }] }],
      archive: [{ slide: { id: "b", elements: [{ type: "image", id: "i2", src: "assets/two.png" }] } }],
    });
    expect(picturePaths(deck)).toEqual(["assets/one.png"]);
  });

  it("leaves out the files of videos and audio, which are not pictures, but keeps the stand-in picture of a video", () => {
    const deck = deckOf({
      slides: [
        {
          id: "a",
          elements: [
            { type: "video", id: "v", src: "assets/clip.webm", preview: "assets/clip-poster.png" },
            { type: "audio", id: "s", src: "assets/talk.mp3" },
            { type: "image", id: "i", src: "assets/photo.png" },
            { type: "group", id: "g", children: [{ type: "image", id: "i3", src: "assets/inner.png" }] },
          ],
        },
      ],
    });
    expect(picturePaths(deck)).toEqual(["assets/clip-poster.png", "assets/photo.png", "assets/inner.png"]);
  });
});
