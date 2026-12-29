// Putting blocks beside each other and taking columns away again: no word is
// lost, blocks nobody typed in keep their bytes, and one Undo takes it back.

import { undo } from "@milkdown/kit/prose/history";
import type { Transaction } from "@milkdown/kit/prose/state";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { blockUnit } from "../menus/units";
import { blockMenuSections } from "../menus/block-menu";
import { moveBlockTo } from "../menus/move-block";
import { openNote } from "../session";
import { addColumn, placeBeside, ratioWith, ratioWithout, removeColumn, tidyColumn, turnIntoColumns, withoutColumnsAt, type Side } from "./edit";
import { caretAt, columnsBlocks, crlf, findText, fixture, makeEditor, shapeOf, type Harness } from "./harness";
import { moveAcross } from "./ops";

let h: Harness;
beforeAll(async () => {
  h = await makeEditor();
});
afterAll(async () => {
  await h.destroy();
});

const doc = () => h.view().state.doc;
const top = (words: string) => doc().resolve(findText(doc(), words)).before(1);
const range = (words: string) => {
  const unit = blockUnit(doc(), findText(doc(), words))!;
  return { from: unit.pos, to: unit.pos + unit.node.nodeSize, count: 1 };
};
const send = (tr: Transaction | null) => {
  expect(tr).not.toBeNull();
  h.view().dispatch(tr!);
};
const beside = (words: string, target: string, side: Side, column: number | null = null) => placeBeside(h.view().state, range(words), { pos: top(target), column, side });
const undone = () => undo(h.view().state, h.view().dispatch);
const block = () => columnsBlocks(doc())[0]!;

/** Spelled in ways the editor does not write itself. */
const ODD = "Title\n=====\n\n* one\n* two\n\nHard\nwrapped __text__.\n\nLast line.\n";
const THREE = "Pre.\n\n<!--columns 20/30/50-->\n\n* a\n* b\n\n<!--column-->\n\nMiddle\nwrapped __bold__.\n\n<!-- column -->\n\n+ plus\n\n<!--/columns-->\n\nPost.\n";

describe("a block put beside another", () => {
  it("makes two columns, keeps every byte of both, and one Undo takes it back", () => {
    const note = openNote(h.crepe, ODD);
    send(beside("wrapped", "one", "right"));
    expect(note.save()).toBe("Title\n=====\n\n<!-- columns -->\n\n* one\n* two\n\n<!-- column -->\n\nHard\nwrapped __text__.\n\n<!-- /columns -->\n\nLast line.\n");
    undone();
    expect(note.save()).toBe(ODD);
  });

  it("goes to the left of it, and keeps CRLF", () => {
    const note = openNote(h.crepe, crlf(ODD));
    send(beside("Last line", "wrapped", "left"));
    expect(note.save()).toBe(crlf("Title\n=====\n\n* one\n* two\n\n<!-- columns -->\n\nLast line.\n\n<!-- column -->\n\nHard\nwrapped __text__.\n\n<!-- /columns -->\n"));
  });

  it("is one column more beside columns, and the others keep their bytes", () => {
    const note = openNote(h.crepe, THREE);
    send(beside("Post.", "Middle", "left", 1));
    expect(note.save()).toBe("Pre.\n\n<!-- columns 15/25/22/38 -->\n\n* a\n* b\n\n<!-- column -->\n\nPost.\n\n<!-- column -->\n\nMiddle\nwrapped __bold__.\n\n<!-- column -->\n\n+ plus\n\n<!--/columns-->\n");
    undone();
    expect(note.save()).toBe(THREE);
  });

  it("takes an item out of a list as a list of its own", () => {
    const note = openNote(h.crepe, "- one\n- two\n\nText.\n");
    send(beside("two", "Text.", "right"));
    expect(note.save()).toBe("- one\n\n<!-- columns -->\n\nText.\n\n<!-- column -->\n\n- two\n\n<!-- /columns -->\n");
  });

  it("does not go beside itself, and columns do not go into columns", () => {
    openNote(h.crepe, THREE);
    expect(beside("Post.", "Post.", "right")).toBeNull();
    expect(beside("Middle", "Middle", "left", 1)).toBeNull();
    expect(beside("Middle", "Middle", "right", 0)).toBeNull();
    const { pos, node } = block();
    expect(placeBeside(h.view().state, { from: pos, to: pos + node.nodeSize, count: 1 }, { pos: top("Post."), column: null, side: "left" })).toBeNull();
  });

  it("a whole column changes places with its width", () => {
    const note = openNote(h.crepe, THREE);
    send(beside("Middle", "Middle", "right", 2));
    expect(shapeOf(block().node)).toBe("columns(20/50/30)[bullet_list | bullet_list | paragraph]");
    expect(note.save()).toContain("Middle\nwrapped __bold__.");
  });
});

describe("the last block that leaves a column", () => {
  it("takes the column with it; with one left they are plain blocks again", () => {
    const text = fixture("01-two-columns.md");
    const note = openNote(h.crepe, "<!-- columns -->\n\nHard\nwrapped.\n\n* star\n\n<!-- column -->\n\nRight.\n\n<!-- /columns -->\n\nAfter.\n");
    const moved = blockUnit(doc(), findText(doc(), "Right."))!;
    const tr = moveBlockTo(h.view().state, moved, doc().content.size)!;
    h.view().dispatch(tidyColumn(tr, doc(), range("Right.")));
    expect(note.save()).toBe("Hard\nwrapped.\n\n* star\n\nAfter.\n\nRight.\n");
    undone();
    expect(columnsBlocks(doc())).toHaveLength(1);
    expect(openNote(h.crepe, text).save()).toBe(text);
  });
});

describe("columns added and taken away", () => {
  it("an added column is empty and the others keep their bytes", () => {
    const note = openNote(h.crepe, THREE);
    send(addColumn(h.view().state, block().pos, 0));
    const saved = note.save();
    expect(saved).toContain("\n\n* a\n* b\n\n<!-- column -->\n\n<!-- column -->\n\nMiddle\nwrapped __bold__.\n\n<!-- column -->\n\n+ plus\n\n<!--/columns-->");
    expect(h.view().state.selection.$from.node(-1).type.name).toBe("column");
  });

  it("a removed column's blocks move into the one before it, or the next for the first", () => {
    const note = openNote(h.crepe, THREE);
    send(removeColumn(h.view().state, block().pos, 1));
    expect(note.save()).toBe("Pre.\n\n<!-- columns 29/71 -->\n\n* a\n* b\n\nMiddle\nwrapped __bold__.\n\n<!-- column -->\n\n+ plus\n\n<!--/columns-->\n\nPost.\n");
    undone();
    expect(note.save()).toBe(THREE);
    caretAt(h.view(), "bold");
    send(removeColumn(h.view().state, block().pos, 1));
    // The caret stays at its word.
    expect(h.view().state.doc.textBetween(h.view().state.selection.from, h.view().state.selection.from + 4)).toBe("bold");
    undone();
    send(removeColumn(h.view().state, block().pos, 0));
    expect(doc().textContent).toContain("abMiddle");
  });

  it("turned back, every block is there with its bytes", () => {
    const note = openNote(h.crepe, THREE);
    send(withoutColumnsAt(h.view().state, block().pos));
    expect(note.save()).toBe("Pre.\n\n* a\n* b\n\nMiddle\nwrapped __bold__.\n\n+ plus\n\nPost.\n");
  });

  it("columns made and turned back leave the page as it was", () => {
    const note = openNote(h.crepe, ODD);
    send(turnIntoColumns(h.view().state, { from: 0, to: doc().content.size, count: doc().childCount }));
    expect(block().node.childCount).toBe(4);
    send(withoutColumnsAt(h.view().state, 0));
    expect(note.save()).toBe(ODD);
  });

  it("widths follow", () => {
    expect(ratioWith([1, 1], 1)).toBe("");
    expect(ratioWith([50, 50], 2)).toBe("");
    expect(ratioWith([40, 60], 2)).toBe("27/40/33");
    expect(ratioWithout([20, 30, 50], 1)).toBe("29/71");
    expect(ratioWithout([30, 30, 40], 2)).toBe("");
  });
});

describe("by keyboard and from the menu", () => {
  it("Alt+Shift+Right puts a block beside the one above, and past the last column in one of its own", () => {
    const note = openNote(h.crepe, "One.\n\nTwo.\n\nThree.\n");
    caretAt(h.view(), "Two.");
    expect(moveAcross(1)(h.view().state, h.view().dispatch)).toBe(true);
    expect(note.save()).toBe("<!-- columns -->\n\nOne.\n\n<!-- column -->\n\nTwo.\n\n<!-- /columns -->\n\nThree.\n");
    expect(h.view().state.selection.$from.parent.textContent).toBe("Two.");
    // Alone in the last column: nowhere to go.
    expect(moveAcross(1)(h.view().state, h.view().dispatch)).toBe(false);
    caretAt(h.view(), "Three.");
    expect(moveAcross(1)(h.view().state, h.view().dispatch)).toBe(true);
    expect(block().node.childCount).toBe(3);
  });

  it("the menu offers columns, and what can be done to the one a block is in", () => {
    openNote(h.crepe, THREE);
    const labels = (words: string) => {
      const items = blockMenuSections(h.view(), range(words).from)[0]!.items;
      const own = items.find((i) => i.key === "columns")!;
      return own.submenu ? own.submenu()[0]!.items.map((i) => i.label) : [own.label];
    };
    expect(labels("Post.")).toEqual(["Turn into columns"]);
    expect(labels("Middle")).toEqual(["Add a column", "Remove this column", "Equal widths", "Turn back into plain blocks"]);
  });
});
