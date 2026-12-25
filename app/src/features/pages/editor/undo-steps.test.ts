// One Ctrl+Z takes back one thing the person did.

import { undo } from "@milkdown/kit/prose/history";
import { describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../test/editor";
import { BIG_PASTE_CHARS, bigPasteBusy } from "./paste-big";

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

  it.each([
    ["# ", "heading"],
    ["1. ", "ordered_list"],
    ["[] ", "bullet_list"],
    ['" ', "blockquote"],
    ["> ", "toggle"],
    ["```js ", "code_block"],
    ["---", "hr"],
    ["$$ ", "math_block"],
  ])("gives back %s", (typed, kind) => {
    editor.open("").type(typed);
    expect(editor.types()[0]).toBe(kind);
    back();
    expect(editor.types()).toEqual(["paragraph"]);
    expect(editor.doc.textContent).toBe(typed);
  });

  it.each(["**bold**", "*slanted*", "~~struck~~", "==marked==", "`code`"])("gives back %s with its marks", (typed) => {
    editor.open("").type(typed);
    expect(editor.doc.firstChild!.firstChild!.marks).toHaveLength(1);
    back();
    expect(editor.doc.textContent).toBe(typed);
    expect(editor.doc.firstChild!.firstChild!.marks).toHaveLength(0);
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
    const text = Array.from({ length: 700 }, (_, i) => `Line ${i} of the log, long enough to count.`).join("\n\n");
    expect(text.length).toBeGreaterThan(BIG_PASTE_CHARS);
    editor.view.dom.dispatchEvent(Object.assign(new Event("paste", { bubbles: true, cancelable: true }), { clipboardData: { files: [], getData: (type: string) => (type === "text/plain" ? text : "") } }));
    await vi.waitFor(() => expect(bigPasteBusy(editor.view)).toBe(false), { timeout: 50_000 });
    expect(editor.doc.childCount).toBeGreaterThan(690);
    editor.type("and on");
    back();
    expect(editor.doc.childCount).toBeGreaterThan(690);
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
