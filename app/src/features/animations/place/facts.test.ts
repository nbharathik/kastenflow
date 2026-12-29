import { describe, expect, it } from "vitest";

import { copyTitle, hasWords, lengthWords, placesOf, usedWords } from "./facts";

describe("what a list says about an animation", () => {
  it("names steps where there are several, and the time", () => {
    expect(lengthWords([{ seconds: 8 }])).toBe("8 s");
    expect(lengthWords([{ seconds: 0.2 }])).toBe("1 s");
    expect(lengthWords([{ seconds: 40 }, { seconds: 25.2 }])).toBe("2 steps · 1 min 5 s");
    expect(lengthWords([{ seconds: 0 }])).toBe("");
    expect(lengthWords([])).toBe("");
  });

  it("counts the places by kind, and says when there are none", () => {
    expect(usedWords(placesOf(undefined))).toBe("Not used yet");
    const places = placesOf({
      notes: [{ path: "a.md", title: "A" }, { path: "b.md", title: "B" }],
      boards: [{ path: "c.canvas", title: "C" }],
      decks: [{ path: "d.deck", title: "D", slides: [{ number: 3, id: "s" }], theme: false }],
    });
    expect(usedWords(places)).toBe("2 pages, 1 deck, 1 whiteboard");
    expect(places.map((place) => place.path)).toEqual(["a.md", "b.md", "d.deck", "c.canvas"]);
    expect(places[2]!.slides).toEqual([3]);
  });

  it("finds every word in any of the texts", () => {
    expect(hasWords("", "Pendulum")).toBe(true);
    expect(hasWords("swing PEND", "Pendulum", "You can swing it", null)).toBe(true);
    expect(hasWords("swing sort", "Pendulum", "You can swing it")).toBe(false);
  });

  it("gives a copy a title nothing has", () => {
    expect(copyTitle("Ball", ["Ball"])).toBe("Ball copy");
    expect(copyTitle("Ball", ["Ball", "ball copy"])).toBe("Ball copy 2");
    expect(copyTitle("x".repeat(200), []).length).toBeLessThanOrEqual(200);
  });
});
