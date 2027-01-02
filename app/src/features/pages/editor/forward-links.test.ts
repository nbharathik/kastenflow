// What the editor holds of the page's link provider passes every call on, the optional ones too: a call left out would
// quietly switch off the menu item that needs it ("Ask AI", "Copy link to this location", "Copy as CSV", "Turn into database").

import { describe, expect, it, vi } from "vitest";

import { forwardLinks } from "./forward-links";
import type { LinkProvider } from "./links";

/** Every call, so that a call added to `LinkProvider` and not listed here does not compile. */
function everyCall(): Required<LinkProvider> {
  return {
    pages: vi.fn(() => []),
    find: vi.fn(() => null),
    linkText: vi.fn(() => "t"),
    open: vi.fn(),
    headings: vi.fn(() => null),
    create: vi.fn(),
    copyLocation: vi.fn(),
    copyBlock: vi.fn(),
    blocks: vi.fn(() => "own" as const),
    nameBlock: vi.fn(async () => "abc123"),
    blockWords: vi.fn(() => "First words"),
    askAbout: vi.fn(),
    openFile: vi.fn(() => true),
    embed: vi.fn(() => null),
    boards: vi.fn(() => []),
    createBoard: vi.fn(),
    mountBoard: vi.fn(),
    openBoard: vi.fn(),
    decks: vi.fn(() => []),
    createDeck: vi.fn(),
    mountDeck: vi.fn(),
    openDeck: vi.fn(),
    diagrams: vi.fn(() => []),
    createDiagram: vi.fn(),
    mountDiagram: vi.fn(),
    openDiagram: vi.fn(),
    mountAnimation: vi.fn(),
    mountSmart: vi.fn(),
    smartOff: vi.fn(() => null),
    smartStarters: vi.fn(() => []),
    smartPages: vi.fn(() => []),
    createSmart: vi.fn(),
    blockGallery: vi.fn(),
    askSmart: vi.fn(),
    mountWidget: vi.fn(),
    canAskForBlock: vi.fn(() => true),
    mountAskBlock: vi.fn(),
    openMenu: vi.fn(() => true),
    webTitle: vi.fn(),
    placeName: vi.fn(() => null),
    people: vi.fn(() => []),
    weekStart: vi.fn(() => 1),
    databases: vi.fn(() => []),
    mountDatabase: vi.fn(),
    openDatabase: vi.fn(),
    createDatabase: vi.fn(),
    viewOf: vi.fn(),
    projectViews: vi.fn(() => []),
    isHomePart: vi.fn(() => false),
    mountProjectView: vi.fn(() => () => {}),
    openProjectView: vi.fn(),
    madeColumns: vi.fn(),
    copyText: vi.fn(),
    turnTableIntoDatabase: vi.fn(),
    moveBlocks: vi.fn(),
  } as unknown as Required<LinkProvider>;
}

describe("forwardLinks", () => {
  it("has every call the page's provider has", () => {
    const held = forwardLinks(() => everyCall());
    expect(Object.keys(held).sort()).toEqual(Object.keys(everyCall()).sort());
  });

  it("passes the four optional calls on to the latest provider", async () => {
    let page = everyCall();
    const held = forwardLinks(() => page);
    // The page's provider is replaced on a render: the call goes to the new one.
    page = everyCall();
    held.copyLocation?.({ text: "Intro", nth: 2 });
    held.copyBlock?.("abc123");
    expect(held.blocks?.({ title: "A" }, () => {})).toBe("own");
    expect(held.blockWords?.("A", "^abc123")).toBe("First words");
    void held.nameBlock?.({ title: "A" }, "hash", 3);
    expect(page.nameBlock).toHaveBeenCalledWith({ title: "A" }, "hash", 3);
    expect(page.copyBlock).toHaveBeenCalledWith("abc123");
    held.askAbout?.({ text: "a block", heading: "Intro" });
    held.copyText?.("a,b", "Copied");
    await held.turnTableIntoDatabase?.({ tag: "x" } as never, { index: 0 } as never);
    expect(page.copyLocation).toHaveBeenCalledWith({ text: "Intro", nth: 2 });
    expect(page.askAbout).toHaveBeenCalledWith({ text: "a block", heading: "Intro" });
    expect(page.copyText).toHaveBeenCalledWith("a,b", "Copied");
    expect(page.turnTableIntoDatabase).toHaveBeenCalledWith({ tag: "x" }, { index: 0 });
  });

  it("hands on all a call was given, also what picks a link in its menu", () => {
    const page = everyCall();
    const held = forwardLinks(() => page);
    const [event, select] = [new MouseEvent("contextmenu"), { picked: false, run: vi.fn() }];
    expect(held.openMenu?.(event, "library/a.md", select)).toBe(true);
    expect(page.openMenu).toHaveBeenCalledWith(event, "library/a.md", select);
  });

  it("leaves the optional calls out when the page has none, so the menus do not offer them", () => {
    const held = forwardLinks(() => ({ pages: () => [], find: () => null, open: vi.fn() }) as unknown as LinkProvider);
    expect(held.copyLocation).toBeUndefined();
    expect(held.copyBlock).toBeUndefined();
    expect(held.askAbout).toBeUndefined();
    expect(held.copyText).toBeUndefined();
    expect(held.turnTableIntoDatabase).toBeUndefined();
  });
});
