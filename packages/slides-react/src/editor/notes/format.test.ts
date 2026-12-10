import { describe, expect, it } from "vitest";

import { applyStyle, styleOfKey } from "./format.ts";

describe("styles in speaker notes", () => {
  it("wraps the words picked, and takes the style off again", () => {
    const on = applyStyle("say hello now", 4, 9, "bold");
    expect(on).toEqual({ text: "say **hello** now", start: 6, end: 11 });
    expect(applyStyle(on.text, on.start, on.end, "bold")).toEqual({ text: "say hello now", start: 4, end: 9 });
    expect(applyStyle("say hello now", 4, 9, "highlight").text).toBe("say ==hello== now");
    // Italic inside bold is italic, not bold taken off.
    expect(applyStyle("**hi**", 2, 4, "italic").text).toBe("***hi***");
  });

  it("starts each line picked with a list or a heading, and takes it off when all have it", () => {
    const on = applyStyle("one\ntwo\nthree", 0, 7, "bullets");
    expect(on.text).toBe("- one\n- two\nthree");
    expect(applyStyle(on.text, on.start, on.end, "bullets").text).toBe("one\ntwo\nthree");
    expect(applyStyle("Intro", 2, 2, "heading").text).toBe("## Intro");
  });

  it("knows the keys", () => {
    const key = (k: string, shift = false) => ({ key: k, ctrlKey: true, metaKey: false, shiftKey: shift, altKey: false });
    expect(styleOfKey(key("b"))).toBe("bold");
    expect(styleOfKey(key("I"))).toBe("italic");
    expect(styleOfKey(key("x", true))).toBe("strike");
    expect(styleOfKey({ ...key("b"), ctrlKey: false })).toBeNull();
  });
});
