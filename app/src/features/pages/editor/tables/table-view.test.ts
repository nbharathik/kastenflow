// A table is only a table until the pointer comes over it; then it has the
// kit's handles, and is still the same table with the same caret.

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import type { EditorView } from "@milkdown/kit/prose/view";
import { afterEach, beforeEach, expect, it } from "vitest";

import { caretAt } from "../columns/harness";
import { createKastenCrepe } from "../crepe";
import { openNote } from "../session";

const PAGE = "Before.\n\n| Name | Qty |\n| --- | --- |\n| apple | 3 |\n| pear | 12 |\n\nAfter.\n";

let crepe: Crepe;
let root: HTMLElement;
let save: () => string;
const view = (): EditorView => crepe.editor.ctx.get(editorViewCtx);
const block = () => root.querySelector<HTMLElement>(".milkdown-table-block")!;
const handles = () => block().querySelectorAll(".handle").length;

beforeEach(async () => {
  root = document.createElement("div");
  document.body.append(root);
  crepe = await createKastenCrepe(root);
  save = openNote(crepe, PAGE).save;
});
afterEach(async () => {
  await crepe.destroy();
  root.remove();
});

it("has no handles until the pointer is over it, and keeps its rows and its caret when they come", () => {
  expect(handles()).toBe(0);
  const cell = [...block().querySelectorAll("td")].find((td) => td.textContent === "apple")!;
  const words = cell.querySelector("p")!.firstChild!;
  document.getSelection()!.setBaseAndExtent(words, 2, words, 2);
  block().dispatchEvent(new Event("pointerenter"));
  expect(handles()).toBe(4);
  expect(block().querySelectorAll("table.children > tbody > tr")).toHaveLength(3);
  expect(cell.isConnected).toBe(true);
  expect(document.getSelection()!.anchorNode).toBe(words);
  expect(document.getSelection()!.anchorOffset).toBe(2);
  block().dispatchEvent(new Event("pointerenter"));
  expect(handles()).toBe(4);
  expect(save()).toBe(PAGE);
});

it("is written the same whether its handles came before or after the change", () => {
  const type = (word: string, letters: string) => {
    caretAt(view(), word);
    view().dispatch(view().state.tr.insertText(letters));
  };
  type("apple", "s");
  block().dispatchEvent(new Event("pointerenter"));
  type("pear", "s");
  expect(block().textContent).toContain("spear");
  expect(save()).toBe(PAGE.replace("apple", "sapple").replace("pear", "spear"));
});
