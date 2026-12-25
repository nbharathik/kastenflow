import { describe, expect, it } from "vitest";

import { noticeOf, withNotice, type NoticeHow, type Toast } from "./notices";

const undo = { label: "Undo", run: () => {} };
const list = (...of: [string, NoticeHow?][]) => of.reduce<Toast[]>((shown, [text, how], i) => withNotice(shown, noticeOf(i, text, how, 0)).shown, []).map((t) => t.text);

describe("the notices on show", () => {
  it("are at most three: what only said something goes first, one with Undo last", () => {
    expect(list(["a", undo], ["b"], ["c"], ["d"])).toEqual(["a", "c", "d"]);
    expect(list(["a", undo], ["b", "failed"], ["c", undo], ["d"])).toEqual(["a", "c", "d"]);
    expect(list(["a", undo], ["b", undo], ["c", undo], ["d"])).toEqual(["b", "c", "d"]);
  });

  it("show a failure that comes again once", () => {
    expect(list(["The disk is full", "failed"], ["b"], ["The disk is full", "failed"])).toEqual(["b", "The disk is full"]);
  });

  it("know a failure by the window's own words too, and offer to try it again", () => {
    expect(noticeOf(1, "Could not open the link", undefined, 0).failed).toBe(true);
    expect(noticeOf(1, "Saved a copy", undefined, 0).failed).toBeUndefined();
    expect(noticeOf(1, "No answer", { failed: true, again: () => {} }, 0).action?.label).toBe("Try again");
  });
});

describe("a notice with a second button", () => {
  it("keeps both", () => {
    const run = () => {};
    expect(noticeOf(1, "Copied 2 slides", { action: { label: "Keep", run }, also: { label: "Open", run } }, 0)).toMatchObject({ action: { label: "Keep" }, also: { label: "Open" } });
  });
});
