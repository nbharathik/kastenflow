// TeX from a page is drawn within limits: no links or pictures, no macro that
// expands without end, and nothing nested deeper than a browser can lay out.

import katex from "katex";
import { describe, expect, it } from "vitest";

import { drawTex } from "./katex-draw";
import { KATEX } from "./math-view";

describe("math from a page", () => {
  it("draws no link or picture", () => {
    const html = katex.renderToString("\\href{javascript:alert(1)}{x} \\url{https://example.com} \\includegraphics{https://example.com/a.png}", {
      ...KATEX,
      throwOnError: false,
    });
    expect(html).not.toMatch(/<a |<img /);
  });

  it("stops a macro that expands without end, and a huge rule", () => {
    expect(() => katex.renderToString("\\def\\a{\\a\\a}\\a", { ...KATEX, throwOnError: true })).toThrow(/expansion/i);
    const html = katex.renderToString("\\rule{1000em}{1000em}", { ...KATEX, throwOnError: false });
    // The TeX itself stays readable in the page, but nothing is drawn that big.
    expect(html).not.toMatch(/(width|height|border[a-z-]*):\s*1000em/);
    expect(html).toMatch(/20em/);
  });

  it("shows TeX nested too deep as it is written, and draws what people write", () => {
    const nested = (depth: number) => "x^{".repeat(depth) + "x" + "}".repeat(depth);
    const host = document.createElement("div");
    expect(drawTex(host, nested(15), true)).toBe(true);
    expect(host.querySelector(".katex")).toBeTruthy();
    // KaTeX reads this one, but a browser's layout would not survive it.
    expect(drawTex(host, nested(150), true)).toBe(false);
    expect(host.innerHTML).toBe(nested(150));
    // And this one KaTeX cannot read at all.
    expect(drawTex(host, nested(3000), true)).toBe(false);
    expect(host.innerHTML).toBe(nested(3000));
    // A slip in the TeX is still pointed out by KaTeX itself.
    expect(drawTex(host, "\\frac{1", true)).toBe(false);
    expect(host.querySelector(".katex-error")).toBeTruthy();
  });
});
