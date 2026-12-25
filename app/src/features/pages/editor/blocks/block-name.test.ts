import { afterEach, describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { duplicateBlock } from "../menus/block-ops";
import { findNamed, named, nameOf, wordsOfBlock } from "./block-names";

const editor = useTestEditor();

const PAGE = [
  "# Head ^h-1",
  "",
  "Plain words with x^2 and [[A link]] ^p1",
  "on two lines",
  "and more  ^P2",
  "",
  "Its name is below",
  "^below",
  "",
  "- one ^i1",
  "  - inner ^i2",
  "- two",
  "",
  "^list",
  "",
  "| a | b |",
  "| - | - |",
  "| 1 | 2 ^no |",
  "",
  "^table",
  "",
  "```js",
  "x ^code",
  "```",
  "",
  "^fence",
  "",
  "> quoted ^q",
  "",
  "^quote",
  "",
  "> [!tip] Title ^t",
  "> Body",
  "",
  "^call",
  "",
  "Not \\^one",
  "",
  "Neither `is ^this`",
  "",
  "A note[^1] and $x ^2$",
  "",
  "[^1]: Words",
  "",
].join("\n");

const has = () => {
  const names: string[] = [];
  editor.doc.descendants((n) => void (n.type.name.startsWith("block_name") && names.push(String(n.attrs.name))));
  return names;
};

afterEach(() => void editor.open(""));

describe("the names of blocks in the file", () => {
  it("are read where a name can stand, and nowhere else", () => {
    editor.open(PAGE);
    expect(has()).toEqual(["h-1", "P2", "below", "i1", "i2", "list", "table", "fence", "q", "quote", "call"]);
    expect(editor.doc.textContent).not.toMatch(/\^(h-1|P2|below|i1|list|table)/);
  });

  it("are kept byte for byte, also in a block that is edited", () => {
    expect(editor.open(PAGE).save()).toBe(PAGE);
    for (const [at, now] of [["Head", "Headx"], ["and more", "and morex"], ["Its name", "Its namex"], ["inner", "innerx"], ["quoted", "quotedx"], ["is below", "is belowx"], ["Not ^one", "Not ^onex"]] as const) {
      editor.open(PAGE).caret(at, true).type("x");
      expect(editor.save()).toBe(PAGE.replace(at.replace("^", "\\^"), now.replace("^", "\\^")));
    }
    const crlf = PAGE.replace(/\n/g, "\r\n");
    expect(editor.open(crlf).save()).toBe(crlf);
  });
});

describe("a name while its block is edited", () => {
  it("stays with the start of a block that is split", () => {
    editor.open("Some words ^a\n\n- item here ^b\n").caret("Some", true).press("Enter");
    expect(editor.save()).toBe("Some ^a\n\n words\n\n- item here ^b\n");
    editor.open("Some words ^a\n\n- item here ^b\n").caret("item", true).press("Enter");
    expect(editor.save()).toBe("Some words ^a\n\n- item ^b\n- here\n");
  });

  it("does not stop Enter at the end, and stays with the words when a line goes in above", () => {
    editor.open("## Plan ^a\n\nEnd\n").caret("Plan", true).press("Enter").type("New");
    expect(editor.types().slice(0, 2)).toEqual(["heading", "paragraph"]);
    expect(editor.save()).toBe("## Plan ^a\n\nNew\n\nEnd\n");
    editor.open("Words ^a\n").caret("Words").press("Enter");
    expect(editor.save().trim()).toBe("Words ^a");
  });

  it("is one when two blocks join, and goes with an emptied one", () => {
    editor.open("One ^a\n\nTwo ^b\n").caret("Two").press("Backspace");
    expect(editor.save()).toBe("OneTwo ^a\n");
    editor.open("One\n\nTwo ^b\n");
    const at = editor.doc.child(0).nodeSize + 1;
    editor.view.dispatch(editor.view.state.tr.delete(at, at + 3));
    expect(editor.save()).toBe("One\n");
    editor.press("Backspace").type("!");
    expect(editor.save()).toBe("One!\n");
  });

  it("is not doubled by a copy, and the first keeps it", () => {
    editor.open("One ^a\n\n> Two\n\n^b\n");
    editor.run(duplicateBlock(0));
    expect(editor.save()).toBe("One ^a\n\nOne\n\n> Two\n\n^b\n");
    editor.open("> Two\n\n^b\n\nEnd\n");
    editor.run(duplicateBlock(0));
    expect(editor.save()).toBe("> Two\n\n^b\n\n> Two\n\nEnd\n");
  });

  it("follows its block when that moves, goes when that goes, and comes back with undo", () => {
    editor.open("> Two\n\n^b\n\nMid\n\nEnd\n");
    const { state } = editor.view;
    const quote = state.doc.child(0);
    const tr = state.tr.delete(0, quote.nodeSize);
    editor.view.dispatch(tr.insert(tr.doc.content.size, quote));
    expect(editor.save()).toBe("Mid\n\nEnd\n\n> Two\n\n^b\n");
    editor.open("> Two\n\n^b\n\nEnd\n");
    editor.view.dispatch(editor.view.state.tr.delete(0, editor.doc.child(0).nodeSize));
    expect(editor.save()).toBe("End\n");
    editor.press("z", { ctrlKey: true });
    expect(editor.save()).toBe("> Two\n\n^b\n\nEnd\n");
  });

  it("is left alone where the file says one twice", () => {
    editor.open("One ^a\n\nTwo ^a\n\nEnd\n").caret("End", true).type("!");
    expect(editor.save()).toBe("One ^a\n\nTwo ^a\n\nEnd!\n");
  });

  it("is not deleted from the line below it", () => {
    editor.open("> Two\n\n^b\n\nEnd\n").caret("End").press("Backspace");
    expect(editor.view.state.selection.$from.parent.textContent).toBe("Two");
    expect(editor.save()).toBe("> Two\n\n^b\n\nEnd\n");
  });
});

describe("giving a name", () => {
  it("puts it where the kind of block has it, in one step, and gives back the one that is there", () => {
    const body = "One\n\n- item\n  - sub\n\n> Quote\n\n![[Page]]\n\n---\n\nEnd ^e\n";
    editor.open(body);
    const at: number[] = [];
    editor.doc.descendants((n, pos) => void (["paragraph", "list_item", "blockquote", "hr"].includes(n.type.name) && at.push(pos)));
    const first = named(editor.view.state, 0)!;
    expect(first.name).toMatch(/^[a-z0-9]{6}$/);
    editor.view.dispatch(first.tr!);
    expect(editor.save()).toBe(body.replace("One", `One ^${first.name}`));
    expect(named(editor.view.state, 0)).toEqual({ name: first.name, tr: null });
    const of = (type: string) => {
      let pos = -1;
      editor.doc.descendants((n, p) => void (pos < 0 && n.type.name === type && (pos = p)));
      return pos;
    };
    const quote = named(editor.view.state, of("blockquote"))!;
    editor.view.dispatch(quote.tr!);
    const item = named(editor.view.state, of("list_item"))!;
    editor.view.dispatch(item.tr!);
    expect(editor.save()).toBe(body.replace("One", `One ^${first.name}`).replace("- item", `- item ^${item.name}`).replace("> Quote", `> Quote\n\n^${quote.name}`));
    expect(named(editor.view.state, of("hr"))).toBeNull();
    const found = findNamed(editor.doc, quote.name)!;
    expect(editor.doc.nodeAt(found)!.type.name).toBe("blockquote");
    expect(nameOf(editor.doc, findNamed(editor.doc, "^E")!)).toBe("e");
    expect(wordsOfBlock(editor.doc.nodeAt(0)!)).toBe("One");
    expect(findNamed(editor.doc, "none")).toBeNull();
  });
});
