import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { placeholderText } from "./placeholder";

const editor = useTestEditor();
const said = () => placeholderText(editor.view.state);

describe("the quiet line on an empty block", () => {
  it("is on an empty page without a click, and gone with the first letter", () => {
    editor.open("");
    expect(said()).toBe("Write, or press / for blocks");
    expect(editor.view.dom.querySelector(".kasten-placeholder.is-page")).not.toBeNull();
    editor.type("a");
    expect(said()).toBeNull();
    expect(editor.view.dom.querySelector(".kasten-placeholder")).toBeNull();
  });

  it("says less on an empty line of a page with words", () => {
    editor.open("one\n").caret("one", true).press("Enter");
    expect(said()).toBe("Press / for blocks");
  });
});
