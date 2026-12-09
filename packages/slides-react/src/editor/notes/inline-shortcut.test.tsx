// Speaker notes styled as they are typed: the closing Markdown mark turns the words into a style and the marks go.

import { afterEach, describe, expect, it } from "vitest";

import { inlineShortcut } from "./rich.ts";
import { toMarkdown } from "./to-markdown.ts";

afterEach(() => document.body.replaceChildren());

/** A box holding one line, with the caret at its end. */
function line(text: string): HTMLElement {
  const root = document.createElement("div");
  root.contentEditable = "true";
  const p = document.createElement("p");
  p.append(text);
  root.append(p);
  document.body.append(root);
  const range = document.createRange();
  range.setStart(p.firstChild as Text, text.length);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
  return root;
}

describe("Markdown marks typed in the notes", () => {
  it.each([
    ["Say **hello*", "*", "STRONG", "Say **hello**"],
    ["Say *hello", "*", "EM", "Say *hello*"],
    ["Say ~~old~", "~", "S", "Say ~~old~~"],
    ["Say ==key=", "=", "MARK", "Say ==key=="],
    ["Run `npm", "`", "CODE", "Run `npm`"],
  ])("%s + %s becomes a style", (typed, key, tag, markdown) => {
    const root = line(typed + key);
    expect(inlineShortcut(root)).toBe(true);
    expect(root.querySelector(tag.toLowerCase())?.textContent).toBe(typed.replace(/^\S+ /, "").replace(/[*~=`]/g, ""));
    expect(toMarkdown(root)).toBe(markdown);
  });

  it("leaves ordinary text alone", () => {
    expect(inlineShortcut(line("2 * 3*"))).toBe(false);
    expect(inlineShortcut(line("snake_case_"))).toBe(false);
    expect(inlineShortcut(line("**bold*"))).toBe(false);
  });
});
