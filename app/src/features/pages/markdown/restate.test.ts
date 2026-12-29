import { describe, expect, it } from "vitest";

import { editText, restate } from "./restate";

const said = (source: string, before: string, after: string) => restate(source, before, after, "before");

describe("a change said in the source's own spelling", () => {
  it("keeps marker, indent and blank lines of the lines that did not change", () => {
    expect(said("*   a\n\n*   b\n    1) c\n", "- a\n- b\n  1. c", "- a\n- bb\n  1. c")).toBe("*   a\n\n*   bb\n    1) c");
  });

  it("spells a new line like the ones beside it", () => {
    expect(said("+ a\n\t+ b", "- a\n  - b", "- a\n  - b\n  - c\n- d")).toBe("+ a\n\t+ b\n\t+ c\n+ d");
    expect(said("> * a", "> - a", "> - a\n> - b")).toBe("> * a\n> * b");
  });

  it("keeps an underlined heading and lines only the source has", () => {
    expect(said("Old title\n=========", "# Old title", "# New title")).toBe("New title\n=========");
    expect(said("<details><summary>A</summary>\n\nb\n\n</details>", "<details>\n<summary>A</summary>\n\nb\n\n</details>", "<details>\n<summary>A</summary>\n\nbb\n\n</details>")).toBe(
      "<details><summary>A</summary>\n\nbb\n\n</details>",
    );
  });

  it("leaves lines of code alone, list-like or not", () => {
    const code = "* x\n\n  ```\n  - a\n\n  * b\n  ```";
    expect(said(code, "- x\n\n  ```\n  - a\n\n  * b\n  ```", "- y\n\n  ```\n  - a\n\n  * b\n  ```")).toBe(code.replace("x", "y"));
  });

  it("does not mistake a table's padding for a change", () => {
    expect(said("a|b\n-|-\n1|2", "| a | b |\n| - | - |\n| 1 | 2 |", "| a   | b |\n| --- | - |\n| 1   | 2 |\n\nmore")).toBe("a|b\n-|-\n1|2\n\nmore");
  });
});

describe("a change in one line", () => {
  it("is made around what only the source has", () => {
    expect(editText("see https://a.org ok", "see <https://a.org> ok", "see <https://a.org> okay", "before")).toBe("see https://a.org okay");
    expect(editText("a_b  ", "a\\_b\\", "a\\_bc\\", "before")).toBe("a_bc  ");
  });
});
