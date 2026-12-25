// Where somebody typed, and which of those places the key goes to next.

import { beforeEach, describe, expect, it } from "vitest";

import { followTyped, forgetTyped, MOST_SPOTS, nextSpot, typedAt } from "./typed-spots";

const type = (path: string, caret: number | null = 0) => typedAt({ place: { view: "page", path }, caret });
const go = (here: { path: string; caret: number | null } | null = null, there = (_path: string) => true) => {
  const spot = nextSpot(here, there);
  return typeof spot === "string" ? spot : `${spot.place.path}@${spot.caret}`;
};

beforeEach(forgetTyped);

describe("the places typed in", () => {
  it("are gone back to from the latest on, and round again", () => {
    type("a.md", 5);
    type("b.md", 9);
    expect(go()).toBe("b.md@9");
    expect(go({ path: "b.md", caret: 9 })).toBe("a.md@5");
    expect(go({ path: "a.md", caret: 5 })).toBe("b.md@9");
  });

  it("start with the one before when the person is at the latest", () => {
    type("a.md", 5);
    type("b.md", 9);
    expect(go({ path: "b.md", caret: 12 })).toBe("a.md@5");
  });

  it("start with the latest again from anywhere else", () => {
    for (const path of ["a.md", "b.md", "c.md"]) type(path);
    expect(go({ path: "c.md", caret: 0 })).toBe("b.md@0");
    expect(go({ path: "elsewhere.md", caret: 0 })).toBe("c.md@0");
  });

  it("are one place while the caret stays near, and two far apart in a page", () => {
    type("a.md", 10);
    type("a.md", 40);
    expect(go({ path: "a.md", caret: 40 })).toBe("only");
    type("a.md", 5000);
    expect(go({ path: "a.md", caret: 5000 })).toBe("a.md@40");
  });

  it("follow a page that moved, and leave out one that is gone", () => {
    type("a.md");
    type("b.md");
    followTyped(new Map([["b.md", "new/b.md"]]));
    expect(go()).toBe("new/b.md@0");
    expect(go(null, (path) => path === "a.md")).toBe("a.md@0");
    expect(go(null, () => false)).toBe("none");
  });

  it("are none before anything is typed, and few after a lot", () => {
    expect(go()).toBe("none");
    for (let i = 0; i < MOST_SPOTS + 3; i++) type(`${i}.md`);
    let here: { path: string; caret: number } | null = null;
    const seen = new Set<string>();
    for (let i = 0; i < 30; i++) {
      const path: string = go(here).split("@")[0]!;
      seen.add(path);
      here = { path, caret: 0 };
    }
    expect(seen.size).toBe(MOST_SPOTS);
  });
});
