import { describe, expect, it } from "vitest";

import { INK_KEYS, type KeyPress, LEAVE_KEY, PRESENTER_KEY, SHOW_KEYS, TIMER_KEYS, actionOf, showsAgain } from "./keys.js";

const of = (key: string, rest: Partial<KeyPress> = {}, pen?: boolean) => actionOf({ key, ...rest }, pen);

describe("what a key does in a talk", () => {
  it("is the same for a capital, and for every key the lists name", () => {
    for (const [small, action] of [["b", "black"], ["w", "white"], ["o", "overview"], ["g", "overview"], ["f", "fullscreen"], ["s", "presenter"], ["n", "next"]] as const) {
      expect([of(small), of(small.toUpperCase())]).toEqual([action, action]);
    }
    const named: Record<string, string> = { "→": "ArrowRight", "←": "ArrowLeft", "↓": "ArrowDown", "↑": "ArrowUp", Space: " ", "Shift Space": " ", Esc: "Escape", "1 2 … Enter": "Enter" };
    for (const [keys] of [...SHOW_KEYS, ...INK_KEYS, ...TIMER_KEYS, PRESENTER_KEY, LEAVE_KEY]) {
      for (const one of keys.split("  ")) expect(of(named[one] ?? one, { shiftKey: one.startsWith("Shift") }), one).not.toBeNull();
    }
  });

  it("goes by the character, so a clicker's full stop and the question mark work on every keyboard", () => {
    expect(of(".", { code: "Period" })).toBe("black");
    // The same button on a French, a Turkish and a Russian keyboard.
    expect(of(":", { code: "Period" })).toBe("black");
    expect(of("ç", { code: "Period" })).toBe("black");
    expect(of("ю", { code: "Period" })).toBe("black");
    // "?" on an English, a German and a French keyboard.
    expect(of("?", { code: "Slash", shiftKey: true })).toBe("keys");
    expect(of("?", { code: "Minus", shiftKey: true })).toBe("keys");
    expect(of("?", { code: "KeyM", shiftKey: true })).toBe("keys");
    expect(of("/", { code: "Slash" })).toBe("black");
  });

  it("takes a letter of another alphabet for the one on the same key, and never an ordinary letter for its neighbour", () => {
    expect(of("и", { code: "KeyB" })).toBe("black");
    expect(of("ц", { code: "KeyW" })).toBe("white");
    // A is where Q is on an English keyboard: it stays an A, and Z a Z.
    expect(of("a", { code: "KeyQ" })).toBe("auto");
    expect(of("z", { code: "KeyW" })).toBe("magnify");
  });

  it("gives the figures as themselves, from the row of a French keyboard too", () => {
    expect(of("7", { code: "Numpad7" })).toBe("7");
    expect(of("&", { code: "Digit1" })).toBe("1");
    expect(of("1", { code: "Digit1", shiftKey: true })).toBe("1");
    expect(of("!", { code: "Digit1", shiftKey: true })).toBeNull();
  });

  it("turns round with Shift, goes past the steps with Alt, and leaves the rest of what is held with a key alone", () => {
    expect(of(" ", { shiftKey: true })).toBe("back");
    expect([of("ArrowLeft", { shiftKey: true }), of("ArrowRight", { shiftKey: true })]).toEqual(["first", "last"]);
    expect(of("ArrowRight", { altKey: true })).toBe("next");
    expect([of("f", { altKey: true }), of("F4", { altKey: true }), of("p", { ctrlKey: true }), of("ArrowRight", { metaKey: true })]).toEqual([null, null, null, null]);
  });

  it("knows the keys that would load the page again", () => {
    expect([of("F5"), of("F5", { ctrlKey: true }), of("r", { ctrlKey: true }), of("R", { metaKey: true, shiftKey: true })]).toEqual(["reload", "reload", "reload", "reload"]);
    expect(of("r")).toBe("restart");
  });

  it("is the way back for P where nothing can be drawn", () => {
    expect([of("p"), of("h"), of("e")]).toEqual(["pen", "highlighter", "erase"]);
    expect([of("p", {}, false), of("h", {}, false), of("e", {}, false)]).toEqual(["back", null, null]);
  });
});

describe("what brings the slide back from under a black or a white screen", () => {
  const again = (key: string, rest: Partial<KeyPress> = {}, presenter = false) => showsAgain({ key, ...rest }, of(key, rest), presenter);

  it("is any key, whatever it does at other times", () => {
    const back = ["ArrowRight", " ", "PageDown", "n", "ArrowLeft", "PageUp", "ArrowDown", "ArrowUp", "Home", "End", "Enter", "Escape", "o", "g", "x", "j", "Backspace", "l", "p", "?", "m", "z", "t"];
    for (const key of back) expect(again(key), key).toBe(true);
  });

  it("is not what still has its own work there: the screens, the window, a question and a slide's number", () => {
    for (const key of ["b", ".", "w", "f", "s", "q", "5", "F5"]) expect(again(key), key).toBe(false);
  });

  it("is not a key held with another, or one that says nothing by itself", () => {
    for (const key of ["Shift", "Control", "Alt", "CapsLock", "AudioVolumeUp", "Tab", "F11", "Dead"]) expect(again(key), key).toBe(false);
    expect(again("c", { ctrlKey: true })).toBe(false);
    expect(again("x", { altKey: true })).toBe(false);
  });

  it("leaves the presenter's window its own keys: the clock, the notes and the tools", () => {
    for (const key of ["t", "r", "d", "+", "-", "l", "p", "?"]) expect(again(key, {}, true), key).toBe(false);
    for (const key of ["ArrowRight", "Escape", "x", "a"]) expect(again(key, {}, true), key).toBe(true);
  });
});
