// Enter and Backspace in a toggle's body never take the toggle or its title
// away, as ProseMirror's own lift would.

import { TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";

const editor = useTestEditor();

const BLANK = "<details>\n<summary>A toggle</summary>\n\n</details>\n";

const toggles = () => editor.types().filter((t) => t === "toggle").length;

/** Puts the caret in the toggle's first body line, after its title. */
function intoBody() {
  const { view } = editor;
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2 + view.state.doc.firstChild!.firstChild!.nodeSize)));
  return editor;
}

describe("keys in a toggle's body", () => {
  it("Enter on the blank body of a new toggle keeps it, title and all, and goes below it", () => {
    editor.open(BLANK);
    intoBody().press("Enter");
    expect(editor.types()).toEqual(["toggle", "paragraph"]);
    expect(editor.doc.firstChild?.firstChild?.textContent).toBe("A toggle");
    editor.type("After");
    expect(editor.save()).toBe(`${BLANK}\nAfter\n`);
  });

  it("Enter on an empty last line leaves the toggle, keeping the lines above", () => {
    const text = "<details open>\n<summary>Plan</summary>\n\nOne\n\n</details>\n";
    editor.open(text).caret("One", true).press("Enter").press("Enter").type("After");
    expect(editor.save()).toBe(`${text}\nAfter\n`);
  });

  it("Enter on an empty line between others adds a line, and the toggle stays whole", () => {
    editor.open("<details open>\n<summary>Plan</summary>\n\nOne\n\nTwo\n\n</details>\n");
    editor.caret("One", true).press("Enter").press("Enter");
    expect(toggles()).toBe(1);
    expect(editor.doc.firstChild?.childCount).toBe(5);
    expect(editor.doc.firstChild?.firstChild?.textContent).toBe("Plan");
  });

  it("Backspace at the start of the body goes to the title and deletes nothing", () => {
    editor.open(BLANK);
    intoBody().press("Backspace");
    expect(editor.save()).toBe(BLANK);
    const { $from } = editor.view.state.selection;
    expect($from.parent.type.name).toBe("toggle_title");
    expect($from.parentOffset).toBe("A toggle".length);
  });

  it("leaves Enter and Backspace alone elsewhere", () => {
    editor.open("<details open>\n<summary>Plan</summary>\n\n- item\n\n</details>\n");
    // An empty item leaves its list, not the toggle.
    editor.caret("item", true).press("Enter").press("Enter");
    expect(toggles()).toBe(1);
    expect(editor.doc.firstChild?.childCount).toBe(3);
  });
});

describe("keys in a title", () => {
  const TOGGLE = "<details open>\n<summary>A toggle</summary>\n\nBody\n\n</details>\n";

  it("Enter goes on in the body, taking the words after the caret along", () => {
    editor.open(BLANK).caret("A toggle", true).press("Enter").type("words");
    expect(editor.save()).toBe("<details>\n<summary>A toggle</summary>\n\nwords\n\n</details>\n");
    editor.open(TOGGLE).caret("toggle").press("Enter");
    expect(editor.save()).toBe("<details open>\n<summary>A</summary>\n\ntoggle\n\nBody\n\n</details>\n");
  });

  it("Backspace at the start makes the toggle text, its body following", () => {
    editor.open(TOGGLE).caret("A toggle").press("Backspace");
    expect(editor.save()).toBe("A toggle\n\nBody\n");
    editor.open("> [!tip] Title\n> Body\n").caret("Title").press("Backspace");
    expect(editor.save()).toBe("> [!tip]\n> Title\n>\n> Body\n");
  });

  it("Delete at the end brings the first line of the body up", () => {
    editor.open(TOGGLE).caret("A toggle", true).press("Delete");
    expect(editor.save()).toBe("<details open>\n<summary>A toggleBody</summary>\n\n</details>\n");
  });

  it("Backspace at the start of a callout's body goes to its title", () => {
    editor.open("> [!tip] Title\n> Body\n").caret("Body").press("Backspace");
    expect(editor.view.state.selection.$from.parent.type.name).toBe("callout_title");
    expect(editor.save()).toBe("> [!tip] Title\n> Body\n");
  });
});

describe("folding", () => {
  const folded = () => editor.view.dom.querySelector(".kasten-callout")!.classList.contains("is-folded");

  it("starts a callout written with - folded, and one with + open; Ctrl+Enter folds either", () => {
    editor.open("> [!tip]- Title\n> Body\n");
    expect(folded()).toBe(true);
    editor.open("> [!tip]+ Other\n> Body\n");
    expect(folded()).toBe(false);
    editor.caret("Body").press("Enter", { ctrlKey: true });
    expect(folded()).toBe(true);
    // The caret was in a line folded away: it goes to the title.
    expect(editor.view.state.selection.$from.parent.type.name).toBe("callout_title");
    expect(editor.save()).toBe("> [!tip]+ Other\n> Body\n");
  });

  it("shows each page's blocks as its file says, whatever was folded on the page before", () => {
    editor.open("<details open>\n<summary>A</summary>\n\nBody\n\n</details>\n");
    editor.open("<details>\n<summary>B</summary>\n\nBody\n\n</details>\n");
    expect(editor.view.dom.querySelector(".kasten-toggle")!.classList.contains("is-open")).toBe(false);
  });
});
