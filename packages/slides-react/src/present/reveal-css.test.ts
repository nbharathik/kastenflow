import { describe, expect, it } from "vitest";

import presentCss from "./present.css?raw";
import { REVEAL_CSS, installRevealCss, withoutPrintRules } from "./reveal-css.ts";

describe("reveal.js's stylesheet", () => {
  it("drops every print block, whole, and keeps what is around it", () => {
    const css = ".a{color:red}@media print{.b{color:blue}@page{size:1px}.c{x:y}}.d{color:green}@media print{.e{z:1}}.f{g:h}";
    expect(withoutPrintRules(css)).toBe(".a{color:red}.d{color:green}.f{g:h}");
  });

  it("is left alone when it has none", () => {
    expect(withoutPrintRules(".a{b:c}@media screen{.d{e:f}}")).toBe(".a{b:c}@media screen{.d{e:f}}");
  });

  it("has the rules of the deck and none that reflow a printed page", () => {
    expect(REVEAL_CSS).toContain(".reveal .slides");
    expect(REVEAL_CSS).toContain(".reveal-viewport");
    expect(REVEAL_CSS).not.toContain("@media print");
    expect(REVEAL_CSS).not.toContain("print-pdf) .reveal p");
  });

  // Tailwind says `[hidden] { display: none !important }` in the layer `base`. An important rule there loses only to a stronger one in the
  // same layer: without this one no transition and no morph has a slide to come from, and the overview shows one slide.
  it("keeps the slides near the current one laid out, in the layer where a host's reset would hide them", () => {
    const [, layer] = /@layer base \{\n([\s\S]*?)\n\}/.exec(presentCss) ?? [];
    expect(layer).toContain('.ks-show .reveal .slides section[hidden]:not([style*="display: none"])');
    expect(layer).toContain("display: block !important");
  });

  it("is in the page while a presentation is open, once however many there are, and gone after", () => {
    const first = installRevealCss();
    const second = installRevealCss();
    expect(document.head.querySelectorAll("style[data-ks-show-reveal]")).toHaveLength(1);
    first();
    first();
    expect(document.head.querySelectorAll("style[data-ks-show-reveal]")).toHaveLength(1);
    second();
    expect(document.head.querySelectorAll("style[data-ks-show-reveal]")).toHaveLength(0);
  });
});
