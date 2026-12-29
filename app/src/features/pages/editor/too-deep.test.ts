import { parserCtx } from "@milkdown/kit/core";
import type { Node } from "@milkdown/kit/prose/model";
import { beforeAll, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { nodesTooDeep } from "./too-deep";

// jsdom has no ClipboardEvent, which the editor asks for.
beforeAll(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));

const editor = useTestEditor();

const lists = `${"- ".repeat(350)}end`;
const quotes = `${"> ".repeat(2000)}end`;
const mixed = `- one\n${"> - ".repeat(200)}end`;
const shallow = (doc: Node) => expect(nodesTooDeep(doc.content)).toBe(false);

it.each([["lists", lists], ["quotes", quotes], ["both", mixed]])("shows %s in each other without end as the text they are, and leaves the file alone", (_name, deep) => {
  const page = `Before\n\n${deep}\n\nAfter\n`;
  editor.open(page);
  shallow(editor.view.state.doc);
  expect(editor.view.dom.textContent).toContain(deep.slice(-100));
  expect(editor.save()).toBe(page);
  // A change beside it, and one of the block's own neighbours, keep its bytes.
  editor.view.dispatch(editor.view.state.tr.insertText("x", 1));
  expect(editor.save()).toBe(`x${page}`);
});

it("reads so on every way to the editor's blocks", () => {
  const doc = editor.ctx.get(parserCtx)(`${lists}\n\n${quotes}\n`) as Node;
  shallow(doc);
  expect(doc.textContent.length + doc.childCount).toBeGreaterThan(0);
});

it("leaves lists a person nests as lists", () => {
  const page = Array.from({ length: 20 }, (_, i) => `${"  ".repeat(i)}- level ${i}`).join("\n") + "\n";
  editor.open(page);
  expect(editor.view.dom.querySelectorAll("li")).toHaveLength(20);
});

it("pastes the words alone when what is pasted is too deep", () => {
  editor.open("");
  const html = `${"<ul><li><p>a</p>".repeat(120)}${"</li></ul>".repeat(120)}`;
  editor.view.pasteHTML(html);
  shallow(editor.view.state.doc);
  expect(editor.view.state.doc.textContent).toMatch(/a.*a/s);
  editor.open("");
  editor.view.pasteText(lists);
  shallow(editor.view.state.doc);
  expect(editor.view.state.doc.textContent).toBe(lists);
});
