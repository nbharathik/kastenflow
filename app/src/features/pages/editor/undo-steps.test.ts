// One Ctrl+Z takes back one thing the person did.

import { undo } from "@milkdown/kit/prose/history";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { pasteInPieces, piecesOf } from "./paste-big";

// jsdom has no ClipboardEvent, which the editor makes for a paste it is given as text.
beforeEach(() => void vi.stubGlobal("ClipboardEvent", class extends Event {}));

const editor = useTestEditor();
const back = () => editor.run(undo);

describe("undo", () => {
  it("gives back the characters a typing rule used, then the words before them", () => {
    editor.open("").type("- ");
    expect(editor.types()[0]).toBe("bullet_list");
    back();
    expect(editor.doc.textContent).toBe("- ");
    back();
    expect(editor.doc.textContent).toBe("");
  });

  it("takes a new code block back to its marks", () => {
    editor.open("").type("```js");
    editor.press("Enter");
    expect(editor.types()[0]).toBe("code_block");
    back();
    expect(editor.doc.textContent).toBe("```js");
  });

  it("takes back a change of kind without the words typed just before and after it", () => {
    editor.open("").type("words");
    editor.press("1", { ctrlKey: true, altKey: true });
    editor.type(" more");
    back();
    expect(editor.save()).toBe("# words\n");
    back();
    expect(editor.save()).toBe("words\n");
  });

  it("goes back line by line", () => {
    editor.open("").type("one");
    editor.press("Enter").type("two");
    back();
    expect(editor.save()).toBe("one\n");
  });

  it("takes back a big paste whole", async () => {
    editor.open("");
    const text = Array.from({ length: 1200 }, (_, i) => `Line ${i} of the log, long enough to count.`).join("\n\n");
    expect(piecesOf(text).length).toBeGreaterThan(1);
    await pasteInPieces(editor.view, text);
    back();
    expect(editor.doc.textContent).toBe("");
  });

  it("gives the typed characters of an arrow back with Backspace", () => {
    editor.open("").type("a ->");
    expect(editor.doc.textContent).toBe("a →");
    editor.press("Backspace");
    expect(editor.doc.textContent).toBe("a ->");
  });
});
