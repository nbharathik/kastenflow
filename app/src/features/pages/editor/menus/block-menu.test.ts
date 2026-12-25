import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { MenuItem } from "../ui/popover";
import { blockMenuSections } from "./block-menu";
import { setLocationCopier, type HeadingSpot } from "./location-link";
import { setBlockMover } from "../move-out/mover";
import type { PickedBlocks } from "../links";

const editor = useTestEditor();

function items(pos: number): MenuItem[] {
  return blockMenuSections(editor.view, pos).flatMap((s) => s.items);
}
const item = (pos: number, key: string) => items(pos).find((i) => i.key === key)!;

describe("the block menu", () => {
  it("offers Notion's actions for a text block", () => {
    editor.open("Hello\n");
    expect(items(0).map((i) => i.label)).toEqual(["Turn into", "Turn into columns", "Colour", "Duplicate", "Delete"]);
  });

  it("marks the block's current kind under Turn into", () => {
    editor.open("## Two\n");
    const turn = item(0, "turn-into").submenu!().flatMap((s) => s.items);
    expect(turn.filter((i) => i.active).map((i) => i.key)).toEqual(["h2"]);
    turn.find((i) => i.key === "quote")!.onPick!();
    expect(editor.save()).toBe("> Two\n");
  });

  it("turns a block into an equation and back", () => {
    editor.open("x^2\n");
    item(0, "turn-into").submenu!().flatMap((s) => s.items).find((i) => i.key === "math")!.onPick!();
    expect(editor.save()).toBe("$$\nx^2\n$$\n");
    const turn = item(0, "turn-into").submenu!().flatMap((s) => s.items);
    expect(turn.filter((i) => i.active).map((i) => i.key)).toEqual(["math"]);
    turn.find((i) => i.key === "text")!.onPick!();
    expect(editor.save()).toBe("x^2\n");
  });

  it("colours, duplicates and deletes the block", () => {
    editor.open("One\n\nTwo\n");
    const colour = item(0, "color").submenu!().flatMap((s) => s.items);
    colour.find((i) => i.key === "bg_color-blue")!.onPick!();
    expect(editor.save()).toBe('<span style="background-color: blue">One</span>\n\nTwo\n');
    item(0, "duplicate").onPick!();
    item(0, "delete").onPick!();
    expect(editor.save()).toBe('<span style="background-color: blue">One</span>\n\nTwo\n');
  });

  it("copies a link to a heading's place, counting the headings that share a title, and only for a heading", () => {
    editor.open("## Plan\n\nText\n\n## Plan\n");
    const spots: HeadingSpot[] = [];
    setLocationCopier(editor.view, (spot) => spots.push(spot));
    const headings: number[] = [];
    let paragraph = -1;
    editor.view.state.doc.forEach((node, offset) => {
      if (node.type.name === "heading") headings.push(offset);
      else if (node.type.name === "paragraph") paragraph = offset;
    });
    expect(item(headings[0]!, "copy-location").label).toBe("Copy link to this location");
    item(headings[0]!, "copy-location").onPick!();
    item(headings[1]!, "copy-location").onPick!();
    expect(spots).toEqual([
      { text: "Plan", nth: 1 },
      { text: "Plan", nth: 2 },
    ]);
    expect(items(paragraph).map((i) => i.key)).not.toContain("copy-location");
    // A page that cannot make a link (no copier) offers none.
    setLocationCopier(editor.view, undefined);
    expect(items(headings[0]!).map((i) => i.key)).not.toContain("copy-location");
  });

  it("has no Turn into or Colour for a divider", () => {
    editor.open("---\n");
    expect(items(0).map((i) => i.key)).toEqual(["duplicate", "delete"]);
  });

  it("moves the blocks to a page of their own or to another, only where the page can and the lines are theirs", () => {
    editor.open("# Big plan\n\nText\n\n> quoted\n");
    const asked: [PickedBlocks, string][] = [];
    setBlockMover(editor.view, editor.ctx, (blocks, to) => void asked.push([blocks, to]));
    try {
      const turn = item(0, "turn-into").submenu!().flatMap((s) => s.items);
      expect(turn.at(-1)!.label).toBe("Page");
      turn.at(-1)!.onPick!();
      const range = { from: 0, to: editor.doc.child(0).nodeSize + editor.doc.child(1).nodeSize, count: 2 };
      blockMenuSections(editor.view, 0, range).flatMap((s) => s.items).find((i) => i.key === "move-to-page")!.onPick!();
      expect(asked.map(([blocks, to]) => [blocks.title, blocks.count, to])).toEqual([["Big plan", 1, "new"], ["Big plan", 2, "choose"]]);
      expect(asked[1]![0].lines(editor.save())).toEqual({ lines: { from: 0, to: 2 } });
      // A quote's own lines stay with it; the quote as a whole can go.
      const quote = range.to;
      expect(items(quote).map((i) => i.key)).toContain("move-to-page");
      expect(items(quote + 1).map((i) => i.key)).not.toContain("move-to-page");
    } finally {
      setBlockMover(editor.view, editor.ctx, undefined);
    }
  });
});
