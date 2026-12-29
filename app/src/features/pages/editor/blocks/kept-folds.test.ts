// A toggle or a callout is found as it was left, and the file never says so.

import { beforeEach, describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { foldKeyCtx } from "../sections/key";
import { foldAt } from "./folds";

const editor = useTestEditor({ foldKey: "note-1" });
const toggle = (title: string, open = "") => `<details${open}>\n<summary>${title}</summary>\n\nx\n\n</details>\n`;
const PAGE = [toggle("Same"), toggle("Same"), toggle("Shown", " open"), "> [!tip]- Tip\n> y\n"].join("\n");
const open = () => [...editor.view.dom.querySelectorAll("[aria-expanded]")].map((el) => el.getAttribute("aria-expanded") === "true");
const flip = (nth: number) => {
  const at: number[] = [];
  editor.doc.forEach((_node, offset) => void at.push(offset));
  foldAt(at[nth]!, editor.view)!.flip();
};

describe("the folds of a page", () => {
  it("are not those of a block with the same title in the page shown before", () => {
    editor.open(PAGE);
    flip(2);
    editor.ctx.set(foldKeyCtx.key, "note-2");
    editor.open(PAGE);
    expect(open()).toEqual([false, false, true, false]);
    editor.ctx.set(foldKeyCtx.key, "note-1");
    editor.open(PAGE);
    expect(open()).toEqual([false, false, false, false]);
    editor.open("Another page\n");
  });

  beforeEach(() => localStorage.clear());

  it("are as they were left when it is opened again, and the file stays as it is", () => {
    editor.open(PAGE);
    expect(open()).toEqual([false, false, true, false]);
    for (const nth of [1, 2, 3]) flip(nth);
    editor.open("Another page\n");
    editor.open(PAGE);
    expect(open()).toEqual([false, true, false, true]);
    expect(editor.save()).toBe(PAGE);
  });

  it("are the file's again once they are put back", () => {
    editor.open("Another page\n");
    editor.open(PAGE);
    flip(1);
    flip(1);
    expect(JSON.parse(localStorage.getItem("kasten.block-folds")!)).toEqual([]);
  });
});
