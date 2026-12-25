import { beforeEach, describe, expect, it } from "vitest";

import { followLeft, forgetWindow, keepSpot, leave, leftAt, startAnew } from "./left-at";
import type { PageSession } from "./page-session";

const PAGE = "library/a.md";

beforeEach(() => {
  forgetWindow();
  localStorage.clear();
  forgetWindow();
});

describe("where a page was left", () => {
  it("is there after the window starts again, in its own tab, without the caret", () => {
    keepSpot("t1", PAGE, { scroll: 420, into: 300 });
    leave({ path: PAGE } as PageSession, "t1", { scroll: 420, into: 300, caret: 12 });
    expect(leftAt("t1", PAGE)?.caret).toBe(12);
    forgetWindow();
    expect(leftAt("t1", PAGE)).toEqual({ scroll: 420, into: 300, caret: null });
    expect(leftAt("t2", PAGE)).toBeNull();
    expect(leftAt(null, PAGE)).toBeNull();
  });

  it("is forgotten for a page opened anew or scrolled back to its top, and follows a renamed one", () => {
    keepSpot("t1", PAGE, { scroll: 420 });
    followLeft(new Map([[PAGE, "library/b.md"]]));
    forgetWindow();
    expect(leftAt("t1", PAGE)).toBeNull();
    expect(leftAt("t1", "library/b.md")?.scroll).toBe(420);
    startAnew("t1", "library/b.md");
    keepSpot("t2", PAGE, { scroll: 90 });
    keepSpot("t2", PAGE, { scroll: 0 });
    forgetWindow();
    expect([leftAt("t1", "library/b.md"), leftAt("t2", PAGE)]).toEqual([null, null]);
  });

  it("starts at the top when what was kept cannot be read", () => {
    localStorage.setItem("kasten.pagePlaces", JSON.stringify({ [`t1|${PAGE}`]: { scroll: "far" }, [`t2|${PAGE}`]: null }));
    forgetWindow();
    expect([leftAt("t1", PAGE), leftAt("t2", PAGE)]).toEqual([null, null]);
  });
});
