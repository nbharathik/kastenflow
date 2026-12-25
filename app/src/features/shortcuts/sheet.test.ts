// The sheet of all keys: the view in front first, every place after it, and a search over all of them.

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { searchSheet, sheetGroups, spotOf, textUseOf } from "./sheet";
import { useKeys } from "./store";

beforeEach(() => {
  localStorage.clear();
  useKeys.getState().resetAll();
});
afterEach(() => useKeys.getState().resetAll());

const DECK = [{ title: "Text", rows: [{ keys: "Ctrl+,", does: "Subscript" }] }];
const groups = (view: "home" | "page" | "boards" | "slides" | "tasks", path?: string, letters = true) => {
  const { keymap, overrides } = useKeys.getState();
  return sheetGroups({ view, path }, { keymap, overrides, letters, deck: DECK });
};
const found = (query: string) => searchSheet(groups("home"), query).flatMap((g) => g.sections.flatMap((s) => s.rows.map((r) => r.does)));

describe("the sheet of all keys", () => {
  it("starts with the view in front, and lists every other place after it", () => {
    expect(groups("page", "library/a.md").map((g) => g.title)).toEqual(["Here: in a text", "Anywhere", "In a list", "On a whiteboard", "In a deck", "In a chat", "In the calendar", "In triage"]);
    expect(groups("boards", "boards/a.canvas")[0]!.title).toBe("Here: on a whiteboard");
    expect(groups("slides", "library/a.deck")[0]!.title).toBe("Here: in a deck");
    expect(groups("tasks")[0]!.title).toBe("Here: in a list");
    expect(groups("home")[0]!.title).toBe("Anywhere");
  });

  it("lists every command that has a key, whatever its section, and marks what was changed", () => {
    useKeys.getState().set("trash", "Mod+Alt+9");
    const rows = groups("home")[0]!.sections.flatMap((s) => s.rows);
    for (const [id, keys] of Object.entries(useKeys.getState().keymap)) if (keys.length) expect(rows.some((r) => r.does !== id && r.keys.length > 0), id).toBe(true);
    expect(rows.find((r) => r.does === "Go to Trash")).toEqual({ keys: "Ctrl+Alt+9", does: "Go to Trash", changed: true });
    expect(rows.filter((r) => r.changed)).toHaveLength(1);
    expect(rows.map((r) => r.does)).toEqual(expect.arrayContaining(["Import a PDF…", "Fold or unfold this page's properties"]));
  });

  it("goes by the part in use before the view, and has the ways to a view by letters", () => {
    document.body.innerHTML = '<aside class="kasten-chat-dock"><button></button></aside>';
    expect(spotOf({ view: "tasks" }, document.querySelector("button"))).toBe("chat");
    expect(spotOf({ view: "calendar" })).toBe("calendar");
    expect(spotOf({ view: "inbox", path: "triage" })).toBe("triage");
    expect(found("G then T")).toContain("Go to Tasks");
  });

  it("is searched by key, by words and by place", () => {
    expect(found("ctrl+shift+n")).toContain("New page");
    expect(found("whiteboard minimap")).toContain("Minimap");
    expect(found("deck subscript")).toEqual(["Subscript"]);
    expect(found("nothing like it")).toEqual([]);
  });

  it("leaves out the letters while they are off", () => {
    const keys = (letters: boolean) => groups("tasks", undefined, letters).flatMap((g) => g.sections.flatMap((s) => s.rows.map((r) => r.keys)));
    expect(keys(true)).toEqual(expect.arrayContaining(["J K", "?"]));
    expect(keys(false)).not.toContain("J K");
    expect(keys(false)).not.toContain("?");
  });

  it("knows what a key does in a text", () => {
    expect(textUseOf("Mod+U")).toBe("Bold, italic, underline");
    expect(textUseOf("Mod+Alt+2")).toBe("Headings");
    expect(textUseOf("Mod+J")).toBeNull();
  });

  it("puts the board's keys first for a board shown inside a page", () => {
    const groups = sheetGroups({ view: "page", path: "a.md" }, { keymap: {}, overrides: {}, letters: true, deck: [], here: "board" });
    expect(groups[0]).toMatchObject({ spot: "board", here: true });
    expect(groups.filter((group) => group.here)).toHaveLength(1);
  });
});
