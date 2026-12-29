import { afterEach, describe, expect, it, vi } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import type { LinkProvider, PageBlockList } from "../links";
import { pasteBlockLink } from "../paste-link";
import { openBlockMenu } from "./block-menu";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const TRIP = "Book the guesthouse ^book\n\n- pack\n  - the tent ^tent\n- go\n";

const copied: string[] = [];
const nameBlock = vi.fn(async (): Promise<string | null> => "new123");
const list: PageBlockList = { base: "h1", blocks: [{ line: 0, name: "book", words: "Book the guesthouse" }, { line: 2, name: null, words: "pack" }] };
const links: LinkProvider = {
  pages: () => [{ title: "Trip", path: "library/trip.md" }],
  open: vi.fn(),
  linkText: () => "trips/trip|Trip",
  blocks: () => list,
  nameBlock,
  blockWords: (_target, name) => (name === "^book" ? "Book the guesthouse" : null),
  copyBlock: (name) => void copied.push(name),
  embed: (title) => (title.endsWith("rip") ? { stamp: "1", load: async () => ({ title: "Trip", markdown: TRIP, url: (src) => src }) } : null),
};
const editor = useTestEditor({ links });

const rows = () => [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="option"]')].map((row) => row.textContent ?? "");
afterEach(() => {
  editor.press("Escape");
  editor.open("");
  copied.length = 0;
  nameBlock.mockClear();
});

describe("[[Page#^", () => {
  it("lists that page's blocks by their words, and links the one picked", async () => {
    editor.open("See here\n").caret("here").type("[[Trip#^guest");
    expect(rows().join()).toContain("Book the guesthouse");
    expect(rows().join()).not.toContain("pack");
    editor.press("Enter");
    expect(editor.save()).toBe("See [[trips/trip#^book|Trip]] here\n");
  });

  it("has a block without a name given one first, and links the page when that is refused", async () => {
    editor.open("See \n").caret("See", true).type(" [[Trip#^pack").press("Enter");
    await settle();
    expect(nameBlock).toHaveBeenCalledWith(expect.objectContaining({ title: "Trip" }), "h1", 2);
    expect(editor.save().trim()).toBe("See [[trips/trip#^new123|Trip]]");
    nameBlock.mockResolvedValueOnce(null);
    editor.open("See \n").caret("See", true).type(" [[Trip#^pack").press("Enter");
    await settle();
    expect(editor.save().trim()).toBe("See [[trips/trip|Trip]]");
  });

  it("names a block of the page itself in the same step", () => {
    editor.open("Above\n\n> Quote\n\nSee\n\n- below\n").caret("See", true).type(" [[#^quo").press("Enter");
    const saved = editor.save();
    const name = /#\^([a-z0-9]{6})\]\]/.exec(saved)![1]!;
    expect(saved.replace(/ +\n/g, "\n")).toBe(`Above\n\n> Quote\n\n^${name}\n\nSee [[#^${name}]]\n\n- below\n`);
    editor.caret("See", true).open("See\n\n- below\n").caret("See", true).type(" [[#^bel").press("Enter");
    expect(editor.save().replace(/ +\n/g, "\n")).toMatch(/^See \[\[#\^(\w{6})\]\]\n\n- below \^\1\n$/);
  });

  it("shows the block in place after a `!`", async () => {
    editor.open("").type("![[Trip#^book").press("Enter");
    await settle();
    expect(editor.save()).toBe("![[trips/trip#^book|Trip]]\n");
    const card = editor.view.dom.querySelector(".kasten-embed.is-one-block")!;
    expect(card.querySelector(".kasten-embed-body")!.textContent).toBe("Book the guesthouse");
    expect(card.querySelector(".kasten-embed-title")).toBeNull();
    expect(card.querySelector("button")!.title).toBe("Open “Trip”");
  });
});

describe("a link to a block", () => {
  it("reads as the page and the block's first words, never as its name", () => {
    editor.open("A [[Trip#^book]] and [[Trip#^other]] and [[#^own]]\n\nMine ^own\n");
    const shown = [...editor.view.dom.querySelectorAll(".kasten-mention-title")].map((m) => m.textContent);
    expect(shown).toEqual(["Trip › Book the guesthouse", "Trip", "Mine"]);
  });

  it("shows a list item with what is in it, and one line when it is gone", async () => {
    editor.open("![[Trip#^tent]]\n\n![[Trip#^gone]]\n");
    await settle();
    const bodies = [...editor.view.dom.querySelectorAll(".kasten-embed-body")].map((b) => b.textContent);
    expect(bodies).toEqual(["the tent", "This block is no longer in “Trip”."]);
  });

  it("is copied from the block menu, with one name however often", () => {
    editor.open("One\n\n## Head\n");
    const pick = () => {
      const menu = openBlockMenu(editor.view, 0, () => new DOMRect());
      const row = [...document.querySelectorAll<HTMLElement>('[role="menuitem"], [role="option"]')].find((r) => r.textContent?.includes("Copy link to this block"))!;
      row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
      row.click();
      menu.close();
    };
    pick();
    pick();
    expect(new Set(copied).size).toBe(1);
    expect(editor.save()).toBe(`One ^${copied[0]}\n\n## Head\n`);
    editor.caret("One").press("k", { ctrlKey: true, altKey: true });
    expect(copied.at(-1)).toBe(copied[0]);
    openBlockMenu(editor.view, editor.doc.child(0).nodeSize, () => new DOMRect());
    expect(rows().join()).not.toContain("Copy link to this block");
  });

  it("pasted alone on an empty line can show the block there", async () => {
    editor.open("");
    expect(pasteBlockLink(editor.view, editor.ctx, "[[Trip#^book]]")).toBe(true);
    expect(editor.save()).toBe("[[Trip#^book]]\n");
    expect(rows().join()).toMatch(/Link.*Show the block here/);
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", cancelable: true }));
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(editor.save()).toBe("![[Trip#^book]]\n");
    editor.open("Words\n").caret("Words", true);
    expect(pasteBlockLink(editor.view, editor.ctx, "[[Trip#^book]]")).toBe(false);
  });
});
