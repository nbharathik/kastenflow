// "Ask AI" in the block menu: opens the page's AI panel with that block as context. The editor does not know which
// page it holds, so the page hands over what to do (as it does for "Copy link to this location").

import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { MenuItem } from "../ui/popover";
import { blockMenuSections } from "./block-menu";
import { setBlockAsker, type BlockSpot } from "./block-ask";

const editor = useTestEditor();

const items = (pos: number): MenuItem[] => blockMenuSections(editor.view, pos).flatMap((s) => s.items);
const offsets = (): { type: string; pos: number }[] => {
  const found: { type: string; pos: number }[] = [];
  editor.view.state.doc.forEach((node, pos) => found.push({ type: node.type.name, pos }));
  return found;
};

describe("Ask AI in the block menu", () => {
  it("is offered only when the page can open a panel, and the other entries stay as they were", () => {
    editor.open("Hello\n");
    expect(items(0).map((i) => i.label)).toEqual(["Turn into", "Turn into columns", "Colour", "Duplicate", "Delete"]);
    setBlockAsker(editor.view, () => {});
    expect(items(0).map((i) => i.label)).toEqual(["Turn into", "Turn into columns", "Colour", "Ask AI", "Duplicate", "Delete"]);
    setBlockAsker(editor.view, undefined);
    expect(items(0).map((i) => i.key)).not.toContain("ask-ai");
  });

  it("hands over the block's words and the heading it sits under", () => {
    editor.open("Intro words\n\n## Dates\n\nThe launch is in May.\n\nTwo more.\n");
    const spots: BlockSpot[] = [];
    setBlockAsker(editor.view, (spot) => spots.push(spot));
    const [intro, , second, third] = offsets();
    items(intro!.pos).find((i) => i.key === "ask-ai")!.onPick!();
    items(second!.pos).find((i) => i.key === "ask-ai")!.onPick!();
    items(third!.pos).find((i) => i.key === "ask-ai")!.onPick!();
    expect(spots).toEqual([{ text: "Intro words" }, { text: "The launch is in May.", heading: "Dates" }, { text: "Two more.", heading: "Dates" }]);
  });

  it("never changes the page: asking leaves the Markdown as it was", () => {
    editor.open("Keep me\n");
    setBlockAsker(editor.view, () => {});
    items(0).find((i) => i.key === "ask-ai")!.onPick!();
    expect(editor.save()).toBe("Keep me\n");
  });

  it("is not offered for a divider or an empty block (nothing to ask about)", () => {
    editor.open("---\n");
    setBlockAsker(editor.view, () => {});
    expect(items(0).map((i) => i.key)).toEqual(["duplicate", "delete"]);
  });
});
