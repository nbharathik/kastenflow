// The slash menu's recent choices: the last few picked come first, once.

import { beforeEach, describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { BLOCK_CHOICES, matchChoices } from "./catalog";
import { habit, recentChoices, rememberChoice, rememberPick, resetRecents } from "./recents";

const editor = useTestEditor();
const menu = () => document.querySelector<HTMLElement>(".kasten-menu");

beforeEach(() => resetRecents());

describe("recent slash choices", () => {
  it("keeps the last four, newest first, without repeats", () => {
    for (const key of ["code", "h1", "todo", "h1", "quote", "bullet"]) rememberChoice(key);
    expect(recentChoices(BLOCK_CHOICES).map((c) => c.key)).toEqual(["bullet", "quote", "h1", "todo"]);
  });

  it("skips keys the menu no longer offers", () => {
    rememberChoice("not-a-block");
    rememberChoice("h2");
    expect(recentChoices(BLOCK_CHOICES).map((c) => c.key)).toEqual(["h2"]);
  });

  it("does not let a colour or the template gallery push the blocks out of the few places", () => {
    const pick = (key: string) => rememberPick(BLOCK_CHOICES.find((c) => c.key === key)!);
    for (const key of ["h1", "todo", "bullet"]) pick(key);
    pick("template");
    // A colour is not in the block list: the same pick a person makes from the Colour section.
    rememberPick({ ...BLOCK_CHOICES[0]!, key: "text-colour", action: { type: "color", mark: "text_color", color: null } });
    expect(recentChoices(BLOCK_CHOICES).map((c) => c.key)).toEqual(["bullet", "todo", "h1"]);
  });

  it("lists them first under Recent when the menu opens, and not when filtering", () => {
    rememberChoice("todo");
    editor.open("Hello\n").caret("Hello");
    editor.type("/");
    const items = [...menu()!.querySelectorAll<HTMLElement>(".kasten-menu-item")];
    expect(items[0]?.dataset.key).toBe("todo");
    expect(menu()?.textContent).toContain("Recent");
    editor.type("h2");
    expect(menu()?.textContent).not.toContain("Recent");
    editor.press("Escape");
  });

  it("puts a habit first among equal matches, and never before a better one", () => {
    const keys = (query: string) => matchChoices(BLOCK_CHOICES, query, habit).map((c) => c.key);
    rememberChoice("h2");
    expect(keys("h")[0]).toBe("h1");
    for (let i = 0; i < 5; i++) rememberChoice("h2");
    expect(keys("h").slice(0, 2)).toEqual(["h2", "h1"]);
    expect(keys("h1")[0]).toBe("h1");
  });

  it("remembers what was picked", () => {
    editor.open("Hello\n").caret("Hello");
    editor.type("/h2").press("Enter");
    expect(recentChoices(BLOCK_CHOICES).map((c) => c.key)).toEqual(["h2"]);
  });
});
