// What leaves the page says which page it is from, beside the HTML and the text that every program gets (carry.ts).

import { TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { findText, useTestEditor } from "../../../../test/editor";
import { PAGE_BLOCKS_TYPE, blocksGone, blocksOver, dropBlocks, takeBlocks } from "../../../workspace/page-blocks";

const editor = useTestEditor({ foldKey: "projects/plan.md" });

function copied(page: string, from: string, to: string): Map<string, string> {
  editor.open(`${page}\n`);
  const { view } = editor;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, findText(editor.doc, from), findText(editor.doc, to) + to.length)));
  const held = new Map<string, string>();
  const event = new Event("copy", { bubbles: true, cancelable: true });
  Object.assign(event, { clipboardData: { clearData: () => held.clear(), setData: (type: string, value: string) => void held.set(type, value), getData: (type: string) => held.get(type) ?? "" } });
  view.dom.dispatchEvent(event);
  return held;
}

describe("a copy out of the page", () => {
  it("carries its blocks as Markdown, and the text it always had", () => {
    const held = copied("# T\n\n- one\n- two\n\nEnd", "one", "two");
    expect(held.get("text/plain")).toContain("two");
    expect(JSON.parse(held.get(PAGE_BLOCKS_TYPE) ?? "null")).toEqual({ page: "projects/plan.md", markdown: held.get("text/plain") });
    expect(held.get("text/html")).toContain("one");
  });
});

describe("a block dragged by its handle", () => {
  it("is offered to the places that take blocks, and only the one under it gets it", () => {
    const log: string[] = [];
    const target = (name: string, from: number) => ({ over: (_: unknown, x: number) => x >= from && x < from + 10, leave: () => void log.push(`${name} left`), drop: (_: unknown, x: number) => x >= from && x < from + 10 && log.push(name) > 0 });
    const stops = [takeBlocks(target("first", 0)), takeBlocks(target("second", 10))];
    const blocks = { page: "a.md", markdown: "x" };
    expect(blocksOver(blocks, 12, 0)).toBe(true);
    expect(blocksOver(blocks, 50, 0)).toBe(false);
    log.length = 0;
    expect(dropBlocks(blocks, 12, 0)).toBe(true);
    expect(log).toEqual(["first left", "second left", "second"]);
    for (const stop of stops) stop();
    expect(dropBlocks(blocks, 12, 0)).toBe(false);
    blocksGone();
  });
});
