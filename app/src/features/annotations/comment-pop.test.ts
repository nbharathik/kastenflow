// The card for a comment on words selected in a page kept from the web: what
// was typed is saved, whatever closes it.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useWorkspace } from "../workspace/store";
import { leaveCommentPop, openCommentPop } from "./comment-pop";

const save = vi.fn(async (_text: string) => true);
const back = vi.fn();
const field = () => document.querySelector<HTMLTextAreaElement>(".kasten-sel-pop textarea");
const open = (text = "") => {
  openCommentPop({ key: "page:a.md", anchor: { left: 0, top: 0, width: 10, height: 10 }, bounds: null, back, onSave: save });
  if (!text) return;
  field()!.value = text;
  field()!.dispatchEvent(new Event("input"));
};
const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));

beforeEach(() => {
  save.mockClear();
  save.mockResolvedValue(true);
  back.mockClear();
  useWorkspace.setState({ toasts: [] });
});
afterEach(() => leaveCommentPop());

describe("the comment card", () => {
  it.each([
    ["Escape", escape],
    ["a press beside it", () => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))],
    ["its page going out of sight", leaveCommentPop],
    ["the window closing", () => window.dispatchEvent(new Event("pagehide"))],
    ["another card opening", () => open()],
  ])("saves what was typed on %s, once", async (_, close) => {
    open("why it matters");
    close();
    leaveCommentPop();
    await vi.waitFor(() => expect(save.mock.calls).toEqual([["why it matters"]]));
    expect(field()).toBeNull();
  });

  it("just goes when it is empty, and gives the focus back", () => {
    open();
    expect(document.activeElement).toBe(field());
    escape();
    expect(field()).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(back).toHaveBeenCalled();
  });

  it("shows words that could not be saved when it is opened anew", async () => {
    save.mockResolvedValueOnce(false);
    open("kept words");
    escape();
    await vi.waitFor(() => expect(useWorkspace.getState().toasts).toHaveLength(1));
    open();
    expect(field()!.value).toBe("kept words");
    escape();
    await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  });
});
