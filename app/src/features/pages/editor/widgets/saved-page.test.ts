// A web page saved as a note shows the page's words and code: nothing in it is
// drawn as a widget, a link to a page, a to-do or maths. The Markdown is what
// the core writes for the page beside it (its own test compares the two).

import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Crepe } from "@milkdown/crepe";
import { editorViewCtx } from "@milkdown/kit/core";
import { afterEach, expect, it, vi } from "vitest";

import { createKastenCrepe } from "../crepe";
import { openNote } from "../session";

const SAVED = readFileSync(join(__dirname, "../../../../../../fixtures/clip/words.md"), "utf8");

let crepe: Crepe | undefined;
let root: HTMLElement | undefined;

afterEach(async () => {
  await crepe?.destroy();
  root?.remove();
  crepe = undefined;
});

it("shows a saved page's words and code, and draws nothing from them", async () => {
  const mountWidget = vi.fn(() => ({ show: () => {}, unmount: () => {} }));
  root = document.createElement("div");
  root.className = "kasten-page-editor";
  document.body.append(root);
  crepe = await createKastenCrepe(root, { links: { pages: () => [{ title: "Note" }], open: vi.fn(), mountWidget } });
  openNote(crepe, SAVED);

  const kinds = new Set<string>();
  const marks = new Set<string>();
  const boxes: unknown[] = [];
  crepe.editor.ctx.get(editorViewCtx).state.doc.descendants((node) => {
    kinds.add(node.type.name);
    node.marks.forEach((mark) => marks.add(mark.type.name));
    if (node.type.name === "list_item" && node.attrs.checked != null) boxes.push(node.attrs.checked);
  });
  expect(mountWidget).not.toHaveBeenCalled();
  expect(boxes).toEqual([]);
  for (const kind of ["widget", "wiki_link", "math_inline", "math_block", "html", "columns", "heading", "image"]) expect([...kinds]).not.toContain(kind);
  expect([...marks].sort()).toEqual(["inlineCode", "link"]);
  expect(root.textContent).toContain("[[Note]] and ![[Picture]]");
});
