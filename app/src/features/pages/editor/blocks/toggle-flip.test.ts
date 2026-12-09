// A toggle is flipped by its place in one editor's page: with two pages open
// side by side, a toggle at the same place in the other page stays as it is.

import type { EditorView } from "@milkdown/kit/prose/view";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { flipToggleAt } from "./toggle-view";

const editor = useTestEditor();
const folded = () => editor.view.dom.querySelector(".kasten-toggle")?.classList.contains("is-open") ?? false;

describe("flipping a toggle by position", () => {
  it("acts only on the editor it is asked in", () => {
    editor.open("<details>\n<summary>Title</summary>\n\nInside.\n\n</details>\n");
    const before = folded();
    expect(flipToggleAt(0, {} as EditorView)).toBe(false);
    expect(folded()).toBe(before);
    expect(flipToggleAt(0, editor.view)).toBe(true);
    expect(folded()).toBe(!before);
  });
});
