// A page keeps the bytes of everything that was not changed in it, inside a
// block too: pages as other editors write them, one letter typed in each line
// in turn, and only that line differs.

import { undo } from "@milkdown/kit/prose/history";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../test/editor";

const editor = useTestEditor();

/** Pages in the spelling of other editors. */
const PAGES: Record<string, string> = {
  Obsidian: `# Week 12

* first *point*
* second with [[Plan]] and __bold__
	* nested with a tab
	* https://example.org/a_b?c=1 bare
		1) deeper
		2) and next
* [ ] open to-do
* [/] half done
* [X] done, capital

> [!info]- Folded *title*
> First line
> second line
>
> * item in it
> * other item

Text with ==marked words== and a trailing space 
next line of the paragraph

- [ ] 
- [ ] #tag at the start
- last
`,
  Typora: `Heading
=======

Second
------

*   wide marker
*   another wide

    a paragraph in the item

*   third
    1.  numbered inside
    2.  second inside

***

+ plus
+ marks

| Name  | Value |
| ----- | ----: |
| one   |     1 |
| two   |       |

~~~js
const a = 1;

const b = 2;
~~~

Hard break with spaces  
after it
`,
  "VS Code": `Setext and *star* and _underscore_, 5 * 3, a_b_c, <https://a.org> and https://b.org

1. one
1. two
1. three

    indented code
    second line of it

- tight
  - nested
    more of the nested text
  - nested two

    with a paragraph
- [link][ref] and ![alt](img.png "Title")

[ref]: https://example.org "Ref"

Escapes \\* and \\_ and \\# kept &amp; entities &copy;
`,
  GitHub: `<details><summary>Click me</summary>

Inside the **details**:

- a
- b

</details>

> quoted
continued lazily
> > deeper

- [x] merged #12
- [ ] waiting for @someone

\`\`\`diff
- old
+ new
\`\`\`

1. step

   \`\`\`sh
   npm test
   \`\`\`

2. next
`,
};

/** Where a letter is typed: in the last word of each piece of text the page shows. */
function places(): { pos: number; text: string }[] {
  const out: { pos: number; text: string }[] = [];
  editor.doc.descendants((node, pos) => {
    if (node.isText && node.text!.trim() !== "") out.push({ pos: pos + node.nodeSize - 1, text: node.text! });
  });
  return out;
}

describe("one letter typed changes one line", () => {
  it.each(Object.entries(PAGES))("in a page from %s", (_name, body) => {
    editor.open(body);
    expect(editor.save()).toBe(body);
    const was = body.split("\n");
    const wrong: string[] = [];
    for (const { pos, text } of places()) {
      editor.open(body);
      editor.view.dispatch(editor.view.state.tr.insertText("Q", pos));
      const now = editor.save().split("\n");
      const differs = now.flatMap((line, i) => (line === was[i] ? [] : [i]));
      const one = now.length === was.length && differs.length === 1;
      const line = differs[0] ?? 0;
      if (!one || now[line]!.replace("Q", "") !== was[line]) wrong.push(`in "${text}":\n${differs.map((i) => `  ${was[i]} => ${now[i]}`).slice(0, 5).join("\n")}`);
    }
    expect(wrong.join("\n")).toBe("");
  });
});

describe("a list changed in other ways", () => {
  const LIST = "* one\n    * in one\n* two\n\n1) first\n2) second\n3) third\n";

  it("gets new items spelled like its own", () => {
    editor.open(LIST).caret("two", true).press("Enter").type("three");
    expect(editor.save()).toBe(LIST.replace("* two\n", "* two\n* three\n"));
    editor.press("Tab");
    expect(editor.save()).toBe(LIST.replace("* two\n", "* two\n    * three\n"));
    editor.open(LIST).caret("in one", true).press("Enter").type("in two");
    expect(editor.save()).toBe(LIST.replace("in one\n", "in one\n    * in two\n"));
  });

  it("counts on in its own way", () => {
    editor.open(LIST).caret("first", true).press("Enter").type("new");
    expect(editor.save()).toBe(LIST.replace("2) second\n3) third", "2) new\n3) second\n4) third"));
    const ones = "1. a\n1. b\n1. c\n";
    editor.open(ones).caret("a", true).press("Enter").type("new");
    expect(editor.save()).toBe("1. a\n1. new\n1. b\n1. c\n");
  });

  it("keeps the rest when an item is ticked, taken out or lifted out", () => {
    const todos = "* [ ] a_b\n* [X] c\n* [/] d\n";
    editor.open(todos).caret("a_b").press("Enter", { ctrlKey: true });
    expect(editor.save()).toBe(todos.replace("[ ]", "[x]"));
    undo(editor.view.state, editor.view.dispatch);
    expect(editor.save()).toBe(todos);
    editor.open("* a\n* https://b.org\n* c\n* d\n").caret("c", true).press("Enter").press("Enter").type("text");
    expect(editor.save()).toBe("* a\n* https://b.org\n* c\n\ntext\n\n* d\n");
  });
});

describe("what is empty is written as nothing", () => {
  it.each([
    ["an item", "- a\n-\n- b\n"],
    ["a to-do", "- [ ]\n- [x] b\n"],
    ["an item with a list in it", "-\n  - a\n"],
    ["a cell", "| a |  |\n| --- | --- |\n|  | b |\n"],
  ])("%s", (_name, body) => {
    editor.open(body);
    const held = editor.doc;
    editor.caret(body.includes("| b") ? "b" : body.includes(" b") ? "b" : "a").type("Q");
    expect(editor.save()).toBe(body.replace(/([ab])(?=[^ab]*$)/, "Q$1"));
    editor.open(editor.save());
    expect(editor.doc.childCount).toBe(held.childCount);
    expect(editor.save()).not.toContain("<br");
  });

  it("a new item, a to-do and a line in a toggle typed and left empty", () => {
    editor.open("").type("- a").press("Enter").press("Tab");
    expect(editor.save()).toBe("- a\n\n  -\n");
    const held = editor.doc.firstChild!;
    editor.open(editor.save());
    expect(editor.doc.firstChild!.textContent).toBe(held.textContent);
    expect(editor.doc.firstChild!.firstChild!.lastChild!.type.name).toBe("bullet_list");
    editor.open("").type("[] ");
    expect(editor.save()).toBe("- [ ]\n");
    editor.open(editor.save());
    expect(editor.doc.firstChild!.firstChild!.attrs.checked).toBe(false);
    expect(editor.doc.textContent).toBe("");
  });

  it("but words that look like a box stay words", () => {
    editor.open("- \\[ ]\n- b\n");
    expect(editor.doc.firstChild!.firstChild!.attrs.checked).toBe(null);
    expect(editor.doc.textContent).toBe("[ ]b");
  });
});
