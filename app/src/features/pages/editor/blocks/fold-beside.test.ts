// Alt+click on a toggle's arrow: every toggle beside it follows, those inside others stay.

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { foldAt } from "./folds";

const editor = useTestEditor();
const toggle = (title: string, body: string) => `<details>\n<summary>${title}</summary>\n\n${body}\n\n</details>\n`;
const open = () => [...editor.view.dom.querySelectorAll(".kasten-toggle")].map((el) => el.classList.contains("is-open"));

describe("folding toggles that stand beside each other", () => {
  it("opens them all, not the ones inside, and closes them all again; the file stays as it is", () => {
    const page = `${toggle("a", toggle("inside", "x"))}\n${toggle("b", "y")}`;
    editor.open(page);
    expect(open()).toEqual([false, false, false]);
    foldAt(0, editor.view)!.flipBeside();
    expect(open()).toEqual([true, false, true]);
    foldAt(0, editor.view)!.flipBeside();
    expect(open()).toEqual([false, false, false]);
    expect(editor.save()).toBe(page);
  });
});
