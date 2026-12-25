import { describe, expect, it } from "vitest";

import { DEFAULT_KEYS, assign, bindingOf, canBind, formatBinding, lookupFor, resolveKeymap } from "./keymap";

const press = (key: string, mods: Partial<Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "altKey" | "shiftKey">> = {}, code = "") =>
  ({ key, code, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...mods }) as KeyboardEvent;

describe("bindingOf", () => {
  it("reads Ctrl as the main modifier off macOS and Cmd on it", () => {
    expect(bindingOf(press("k", { ctrlKey: true }), false)).toBe("Mod+K");
    expect(bindingOf(press("k", { metaKey: true }), true)).toBe("Mod+K");
    expect(bindingOf(press("k", { ctrlKey: true }), true)).toBe("Ctrl+K");
  });

  it("names shifted symbols by their unshifted key", () => {
    expect(bindingOf(press("?", { ctrlKey: true, shiftKey: true }), false)).toBe("Mod+Shift+/");
    expect(bindingOf(press("|", { ctrlKey: true, shiftKey: true }), false)).toBe("Mod+Shift+\\");
    expect(bindingOf(press(">", { ctrlKey: true, shiftKey: true }), false)).toBe("Mod+Shift+.");
    expect(bindingOf(press("H", { ctrlKey: true, shiftKey: true }), false)).toBe("Mod+Shift+H");
  });

  it("reads the key under Option on macOS, not the character it types", () => {
    expect(bindingOf(press("˚", { altKey: true }, "KeyK"), true)).toBe("Alt+K");
    expect(bindingOf(press("¡", { altKey: true, metaKey: true }, "Digit1"), true)).toBe("Mod+Alt+1");
  });

  it("orders modifiers the same way whatever was pressed first", () => {
    expect(bindingOf(press("ArrowRight", { altKey: true, ctrlKey: true }), false)).toBe("Mod+Alt+ArrowRight");
    expect(bindingOf(press(" ", { ctrlKey: true }), false)).toBe("Mod+Space");
  });

  it("gives nothing for a modifier on its own or a key it cannot name", () => {
    expect(bindingOf(press("Control", { ctrlKey: true }), false)).toBeNull();
    expect(bindingOf(press("Dead", { altKey: true }), false)).toBeNull();
    expect(bindingOf(press("Unidentified", { ctrlKey: true }), false)).toBeNull();
  });
});

describe("the window's default keys and the page editor's", () => {
  // The editor sees a key first, so a window key it also uses never runs while the caret is in a page.
  const EDITOR_OWNED = ["Mod+B", "Mod+I", "Mod+U", "Mod+E", "Mod+D", "Mod+Shift+S", "Mod+Shift+X", "Mod+Shift+H", "Mod+Shift+M", "Mod+Shift+ArrowUp", "Mod+Shift+ArrowDown", "Alt+Shift+ArrowUp", "Alt+Shift+ArrowDown", "Alt+Shift+ArrowLeft", "Alt+Shift+ArrowRight", "Mod+Alt+T", "Mod+Enter", "Mod+/", "Mod+F", "Mod+Alt+F", "Mod+Z", "Mod+Y", "Mod+Shift+Z", ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((d) => `Mod+Alt+${d}`)];

  it("share none but undo, which is each one's own, so every other window key runs from inside a page", () => {
    const shared = Object.entries(DEFAULT_KEYS).filter(([id]) => id !== "undo" && id !== "redo").flatMap(([id, keys]) => keys.filter((k) => EDITOR_OWNED.includes(k)).map((k) => `${id}: ${k}`));
    expect(shared).toEqual([]);
  });

  it("keeps History on Ctrl+Shift+Y, not the highlight's Ctrl+Shift+H", () => {
    expect(DEFAULT_KEYS["page-history"]).toEqual(["Mod+Shift+Y"]);
  });
});

describe("formatBinding", () => {
  it("writes keys as each system does", () => {
    expect(formatBinding("Mod+Shift+N", false)).toBe("Ctrl+Shift+N");
    expect(formatBinding("Mod+Shift+N", true)).toBe("⇧⌘N");
    expect(formatBinding("Mod+Alt+ArrowRight", false)).toBe("Ctrl+Alt+→");
    expect(formatBinding("Mod+Alt+ArrowRight", true)).toBe("⌥⌘→");
    expect(formatBinding("Ctrl+Tab", true)).toBe("⌃Tab");
    expect(formatBinding("Mod+Space", false)).toBe("Ctrl+Space");
  });
});

describe("canBind", () => {
  it("wants Ctrl, Cmd or Alt, so typing never runs a command", () => {
    expect(canBind("Mod+J")).toBe(true);
    expect(canBind("Alt+ArrowLeft")).toBe(true);
    expect(canBind("F6")).toBe(true);
    expect(canBind("J")).toBe(false);
    expect(canBind("Shift+J")).toBe(false);
    expect(canBind("Enter")).toBe(false);
  });
});

describe("resolveKeymap", () => {
  it("starts from the defaults", () => {
    const keymap = resolveKeymap({}, false);
    expect(keymap.palette).toEqual(["Mod+K", "Mod+P"]);
    expect(keymap["new-page"]).toEqual(["Mod+Shift+N"]);
  });

  it("reads Ctrl as the main modifier off macOS, so Ctrl+Tab is one key", () => {
    expect(resolveKeymap({}, false)["next-tab"]).toEqual(["Mod+Tab", "Mod+PageDown"]);
    expect(resolveKeymap({}, true)["next-tab"]).toEqual(["Ctrl+Tab", "Mod+PageDown"]);
  });

  it("lets a person's keys replace a command's, or clear them", () => {
    const keymap = resolveKeymap({ journal: ["Mod+Shift+J"], "new-card": [] }, false);
    expect(keymap.journal).toEqual(["Mod+Shift+J"]);
    expect(keymap["new-card"]).toEqual([]);
    expect(keymap.calendar ?? []).toEqual([]);
  });

  it("leaves a person's key to their command when a new version gives it to another", () => {
    const keymap = resolveKeymap({ print: ["Mod+Q"] }, false);
    expect(keymap.quit).toEqual([]);
    expect(lookupFor(keymap).get("Mod+Q")).toBe("print");
    expect(resolveKeymap({}, false).quit).toEqual(["Mod+Q"]);
  });

  it("ignores stored keys that are not keys", () => {
    const keymap = resolveKeymap({ journal: ["J", 42 as unknown as string, "Mod+Shift+J"] }, false);
    expect(keymap.journal).toEqual(["Mod+Shift+J"]);
  });
});

describe("assign", () => {
  it("gives a command a key, taking it from whichever command had it", () => {
    const { overrides, took } = assign({}, "calendar", "Mod+J", false);
    expect(overrides.calendar).toEqual(["Mod+J"]);
    expect(overrides.journal).toEqual([]);
    expect(took).toEqual(["journal"]);
    const keymap = resolveKeymap(overrides, false);
    expect(lookupFor(keymap).get("Mod+J")).toBe("calendar");
  });

  it("clears a command's keys with null and resets them with undefined", () => {
    const cleared = assign({ journal: ["Mod+Shift+J"] }, "journal", null, false).overrides;
    expect(cleared.journal).toEqual([]);
    const reset = assign(cleared, "journal", undefined, false).overrides;
    expect("journal" in reset).toBe(false);
    expect(resolveKeymap(reset, false).journal).toEqual(DEFAULT_KEYS.journal);
  });

  it("takes a default key back from the command that took it when reset", () => {
    const moved = assign({}, "calendar", "Mod+J", false).overrides;
    const { overrides, took } = assign(moved, "journal", undefined, false);
    expect(took).toEqual(["calendar"]);
    expect(resolveKeymap(overrides, false).calendar).toEqual([]);
    expect(lookupFor(resolveKeymap(overrides, false)).get("Mod+J")).toBe("journal");
  });

  it("leaves a key the person gave to a command there, whatever default a later version brings", () => {
    const keymap = resolveKeymap({ trash: ["Mod+Alt+E"] }, false);
    expect(keymap["last-typed"]).toEqual([]);
    expect(lookupFor(keymap).get("Mod+Alt+E")).toBe("trash");
    expect(resolveKeymap({}, false)["last-typed"]).toEqual(["Mod+Alt+E"]);
  });
});
