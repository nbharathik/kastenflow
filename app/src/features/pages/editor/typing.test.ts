// What is typed stays, in order and in its place: rules that turn typed marks
// into blocks never take the words after them, and a line that changes kind
// keeps everything written in it.

import { CellSelection } from "@milkdown/kit/prose/tables";
import { TextSelection } from "@milkdown/kit/prose/state";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";

const editor = useTestEditor();
const ctrlAlt = { ctrlKey: true, altKey: true };
const RICH = "See [[Plan]], **bold**, [a site](https://a.org) and `code`";

/** Types `lines` as a person does, Enter between them, into an empty page. */
function typed(...lines: string[]): string {
  editor.open("");
  lines.forEach((line, i) => {
    if (i > 0) editor.press("Enter");
    editor.type(line);
  });
  return editor.save();
}

describe("words typed around a mark", () => {
  it("follow a divider, with or without Enter or a space after it", () => {
    editor.open("").type("---").type("next words");
    expect(editor.save()).toBe("---\n\nnext words\n");
    expect(typed("---", "next words")).toBe("---\n\nnext words\n");
    editor.open("").type("--- next words");
    expect(editor.save()).toBe("---\n\nnext words\n");
    expect(typed("before", "---", "after")).toBe("before\n\n---\n\nafter\n");
  });

  it("stay below a divider typed in front of them", () => {
    editor.open("words\n").caret("words").type("---").type("more ");
    expect(editor.save()).toBe("---\n\nmore words\n");
  });

  it.each(["5 * 3 * 2 = 30", "2*3*4", "~5 min", "about ~5 min or ~6", "a ** b ** c", "a_b_c", "~a~ b", "x -- y", "C:\\a\\b"])("are not formatted: %s", (line) => {
    editor.open("").type(line);
    const marks: string[] = [];
    editor.doc.descendants((n) => void n.marks.forEach((m) => marks.push(m.type.name)));
    expect(marks).toEqual([]);
    expect(editor.doc.textContent).toBe(line);
    // The file says the same when it is opened again.
    const saved = editor.save();
    editor.open(saved);
    expect(editor.doc.textContent).toBe(line);
  });

  it("are written without needless backslashes", () => {
    expect(typed("~5 min")).toBe("~5 min\n");
    expect(typed("5 * 3 * 2")).toBe("5 * 3 * 2\n");
    expect(typed("run snake_case_name on items[0] now")).toBe("run snake_case_name on items[0] now\n");
  });

  it.each(["__init__", "**kw** and a -> b", "[[Plan]]", "~~x~~", "$HOME$", "[a](b.c)"])("are code between back ticks, as typed: %s", (code) => {
    expect(typed(`see \`${code}\` and **more**`)).toBe(`see \`${code}\` and **more**\n`);
  });

  it("lose no page link to the marks typed round it", () => {
    editor.open("see [[Plan]]\n").caret("see ").type("`");
    editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.atEnd(editor.doc)));
    editor.type("`");
    expect(editor.save()).toContain("[[Plan]]");
    editor.open("$5 for [[Plan]] and 6").caret("and 6", true).type("$");
    expect(editor.save()).toContain("[[Plan]]");
  });

  it("have arrows, but none with a longer line", () => {
    expect(typed("a -> b <- c <-> d")).toBe("a → b ← c ↔ d\n");
    expect(typed("a --> b <-- c")).toBe("a --> b <-- c\n");
  });

  it("are formatted when the marks hug them", () => {
    expect(typed("an *open* and ~~old~~ **thing**")).toBe("an *open* and ~~old~~ **thing**\n");
  });
});

describe("a callout typed as Obsidian writes it", () => {
  it("becomes one, with its title and its fold", () => {
    expect(typed("> [!tip] Look here", "Words")).toBe("> [!tip] Look here\n> Words\n");
    expect(typed("> [!warning]- Later", "Words")).toBe("> [!warning]- Later\n> Words\n");
  });
});

describe("links typed out", () => {
  const links = () => {
    const out: string[] = [];
    editor.doc.descendants((n) => void n.marks.forEach((m) => m.type.name === "link" && out.push(`${n.text}>${String(m.attrs.href)}`)));
    return out;
  };

  it("an address is a link, without the mark after it", () => {
    expect(typed("see https://a.org/x_y, and (https://b.org/q?a=1). End")).toBe("see https://a.org/x_y, and (https://b.org/q?a=1). End\n");
    expect(links()).toEqual(["https://a.org/x_y>https://a.org/x_y", "https://b.org/q?a=1>https://b.org/q?a=1"]);
    expect(typed("go to https://a.org/x now")).toBe("go to https://a.org/x now\n");
    // `,b` typed on to an address is part of it, in the page as in the file.
    editor.open("<https://a.org/x>,b\n").caret("b", true).type("c");
    expect(editor.save()).toBe("https://a.org/x,bc\n");
    expect(links()).toEqual(["https://a.org/x,bc>https://a.org/x,bc"]);
  });

  it("an address goes where it says after a change, and ends where a space is typed", () => {
    editor.open("At https://a.org/one now\n").caret("/one", true).type("s");
    expect(links()).toEqual(["https://a.org/ones>https://a.org/ones"]);
    expect(editor.save()).toBe("At https://a.org/ones now\n");
    editor.caret("a.org/", true).type(" ");
    expect(links()).toEqual(["https://a.org/>https://a.org/"]);
  });

  it("a link with words of its own keeps its address, and ends at its end", () => {
    editor.open("[https://a.org](https://b.org/long) end\n").caret("https://a.org", true).type("x");
    expect(links()).toEqual(["https://a.org>https://b.org/long"]);
    editor.open("[a site](https://b.org) end\n").caret("a si").type("My ");
    expect(editor.doc.textContent).toBe("My a site end");
  });

  it("[words](address) becomes the link", () => {
    expect(typed("see [the **plan**](https://a.org/b) now")).toBe("see [the **plan**](https://a.org/b) now\n");
    expect(links()).toEqual(["the >https://a.org/b", "plan>https://a.org/b"]);
    expect(typed("call f[i](x) here")).toMatch(/^call f\\?\[i\\?\]\\?\(x\) here\n$/);
    expect(links()).toEqual([]);
  });

  it("an address in code stays code", () => {
    typed("`https://a.org`");
    expect(links()).toEqual([]);
  });
});

describe("Tab in a sentence", () => {
  it("types no spaces", () => {
    editor.open("One sentence\n").caret("sentence");
    editor.press("Tab");
    editor.press("Tab");
    expect(editor.save()).toBe("One sentence\n");
  });
});

describe("a line that changes kind keeps its links and formatting", () => {
  it.each([
    ["1", `# ${RICH}\n`],
    ["7", `<details>\n<summary>${RICH}</summary>\n\n</details>\n`],
    ["8", `\`\`\`\n${RICH}\n\`\`\`\n`],
    ["4", `- [ ] ${RICH}\n`],
  ])("with Ctrl+Alt+%s", (digit, expected) => {
    editor.open(`${RICH}\n`).caret("See");
    editor.press(digit, ctrlAlt);
    expect(editor.save()).toBe(expected);
  });

  it("with several lines at once", () => {
    editor.open(`${RICH}\n\nAnd *more*\n`).caret("See");
    const { view } = editor;
    view.dispatch(view.state.tr.setSelection(TextSelection.create(editor.doc, 1, editor.doc.content.size - 1)));
    editor.press("8", ctrlAlt);
    expect(editor.save()).toBe(`\`\`\`\n${RICH}\n\`\`\`\n\n\`\`\`\nAnd *more*\n\`\`\`\n`);
  });
});

describe("with the caret in a table's cell", () => {
  const TABLE = "| a | b |\n| - | - |\n| one | two |\n";
  const start = () => editor.open(`${TABLE}\nAfter\n`).caret("one");

  it("Ctrl+D copies the whole table", () => {
    start().press("d", { ctrlKey: true });
    expect(editor.types()).toEqual(["table", "table", "paragraph"]);
  });

  it("turning into another kind leaves the table alone", () => {
    for (const digit of ["0", "1", "4", "5", "6", "7", "8"]) {
      start().press(digit, ctrlAlt);
      expect(editor.save()).toBe(`${TABLE}\nAfter\n`);
    }
  });

  it("Escape picks the table, and Delete then takes it", () => {
    start().press("Escape");
    expect(editor.view.state.selection.toJSON()).toMatchObject({ type: "node", anchor: 0 });
    editor.press("Delete");
    expect(editor.save()).toBe("After\n");
  });

  it("Escape in cells picked together does too", () => {
    start();
    const cells: number[] = [];
    editor.doc.descendants((n, pos) => void (n.type.name === "table_cell" && cells.push(pos)));
    editor.view.dispatch(editor.view.state.tr.setSelection(CellSelection.create(editor.doc, cells[0]!, cells[1]!)));
    editor.press("Escape");
    expect(editor.view.state.selection.toJSON()).toMatchObject({ type: "node", anchor: 0 });
  });

  it("marks typed at a cell's start stay text", () => {
    for (const mark of ["> ", "[] ", '" ', "# ", "- ", "1. ", "---"]) {
      editor.open("| a | b |\n| - | - |\n|  | two |\n");
      const cell = editor.view.dom.querySelector("td p, td")!;
      editor.view.dispatch(editor.view.state.tr.setSelection(CellSelection.near(editor.doc.resolve(editor.view.posAtDOM(cell, 0)))));
      editor.type(`${mark}x`);
      expect(editor.types().filter((type) => type !== "paragraph"), mark).toEqual(["table"]);
      expect(editor.doc.textContent, mark).toContain(`${mark}x`);
    }
  });
});

describe("Enter in a list", () => {
  it("after a ticked to-do makes an open one", () => {
    editor.open("- [x] done\n").caret("done", true);
    editor.press("Enter").type("next");
    expect(editor.save()).toBe("- [x] done\n- [ ] next\n");
  });

  it("keeps every letter typed after it", async () => {
    editor.open("- one\n").caret("one", true);
    for (const word of ["two", "three", "four"]) {
      editor.press("Enter").type(word[0]!);
      await new Promise((done) => requestAnimationFrame(done));
      editor.type(word.slice(1));
    }
    expect(editor.save()).toBe("- one\n- two\n- three\n- four\n");
  });
});

describe("lists that meet", () => {
  const between = (page: string) => editor.open(`${page}\n`).caret("mid");

  it("are one again, and the items below keep their marks", () => {
    between("- a\n\nmid\n\n- c").press("Backspace");
    expect(editor.save()).toBe("- amid\n- c\n");
    between("1. a\n\nmid\n\n2. c").press("6", ctrlAlt);
    expect(editor.save()).toBe("1. a\n2. mid\n3. c\n");
    between("- a\n\n# mid\n\n- c").press("5", ctrlAlt);
    expect(editor.save()).toBe("- a\n- mid\n- c\n");
    between("- [x] a\n\nmid\n\n- [ ] c").type("[] ");
    expect(editor.save()).toBe("- [x] a\n- [ ] mid\n- [ ] c\n");
    between("- a\n\nmid\n\n- c").type("- ");
    expect(editor.save()).toBe("- a\n- mid\n- c\n");
    between("- a\n\nmid\n\n- c").press("Escape").press("Delete");
    expect(editor.save()).toBe("- a\n- c\n");
  });

  it("come apart again with one undo", () => {
    between("- a\n\nmid\n\n- c").press("Backspace").press("z", { ctrlKey: true });
    expect(editor.save()).toBe("- a\n\nmid\n\n- c\n");
  });

  it("stay two where the page was written with two", () => {
    editor.open("- a\n\n* b\n\nmid\n").caret("mid").type("- ");
    expect(editor.save()).toBe("- a\n\n* b\n* mid\n");
    editor.open("- a\n\n* b\n").caret("b").type("**x** ");
    expect(editor.save()).toBe("- a\n\n* **x** b\n");
  });
});

describe("an item with items under it", () => {
  it("takes them along into a toggle", () => {
    editor.open("- [x] a\n  - [ ] sub\n- [ ] b\n").caret("a").press("7", ctrlAlt);
    expect(editor.save()).toBe("<details open>\n<summary>a</summary>\n\n- [ ] sub\n\n</details>\n\n- [ ] b\n");
    expect(editor.press("z", { ctrlKey: true }).save()).toBe("- [x] a\n  - [ ] sub\n- [ ] b\n");
  });
});
