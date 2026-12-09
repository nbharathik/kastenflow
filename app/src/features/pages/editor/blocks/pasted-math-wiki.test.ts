// Pasted HTML can carry any value in a math or wiki-link span's attributes. The page saves whatever
// it takes in: the dollars are 1 or 2, a link's target has no brackets or line breaks, and what
// cannot be cleaned is pasted as the text it was, so no save ever throws and no Markdown rides along.

import { DOMParser as PmParser } from "@milkdown/kit/prose/model";
import { describe, expect, it } from "vitest";

import { useTestEditor } from "../../../../test/editor";
import { clampDollars } from "./math-remark";

const editor = useTestEditor();

/** Pastes `html` into the open page, as the editor takes a paste, and answers what the page would save. */
function paste(html: string): string {
  editor.open("Start\n");
  const { view } = editor;
  const holder = document.createElement("div");
  holder.innerHTML = html;
  const slice = PmParser.fromSchema(view.state.schema).parseSlice(holder);
  view.dispatch(view.state.tr.replaceSelection(slice));
  return editor.save();
}

describe("pasted math", () => {
  it.each(["-1", "Infinity", "0", "abc", "2.5", ""])("takes data-dollars %j as one dollar and saves", (dollars) => {
    const saved = paste(`<p>a <span data-math="x+1" data-dollars="${dollars}"></span> b</p>`);
    expect(saved).toContain("$x+1$");
    expect(saved).not.toContain("$$");
  });

  it("keeps two dollars when it is two", () => {
    expect(paste(`<p>a <span data-math="x+1" data-dollars="2"></span> b</p>`)).toContain("$$x+1$$");
  });

  it("clamps the dollars to 1 or 2, whatever it is given", () => {
    expect([-1, Infinity, 0, NaN, "7", null, undefined, 1, 2, "2"].map(clampDollars)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 2, 2]);
  });

  it("puts a line break in the TeX as a space, and pastes a TeX that holds a lone dollar as the text it was", () => {
    expect(paste(`<p><span data-math="a&#10;b"></span></p>`)).toContain("$a b$");
    const saved = paste(`<p><span data-math="a$ injected $b">kept words</span></p>`);
    expect(saved).toContain("kept words");
    expect(saved).not.toContain("injected");
  });
});

describe("pasted wiki links", () => {
  it("take no brackets or line breaks, so nothing is injected into the Markdown", () => {
    const saved = paste(`<p><span data-wiki-link="a]]&#10;b"></span></p>`);
    expect(saved).toContain("[[a b]]");
    expect(saved).not.toMatch(/\]\]\s*\n\s*b/);
    // One link, and one line for it.
    expect(saved.match(/\[\[/g)).toHaveLength(1);
  });

  it("cannot be hijacked by a target that closes the link early and opens text after it", () => {
    const saved = paste(`<p><span data-wiki-link="x]] [evil](javascript:alert(1)) [[y"></span></p>`);
    expect(saved).not.toContain("]] [evil]");
    expect(saved).not.toContain("](javascript");
  });

  it("paste as the text they held when the target is nothing but brackets", () => {
    const saved = paste(`<p><span data-wiki-link="]]">plain words</span></p>`);
    expect(saved).toContain("plain words");
    expect(saved).not.toContain("[[]]");
  });

  it("keep a good target as it is", () => {
    expect(paste(`<p><span data-wiki-link="Plan#Goals|the goals" data-embed="false"></span></p>`)).toContain("[[Plan#Goals|the goals]]");
  });
});
