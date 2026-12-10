import { describe, expect, it } from "vitest";

import inkCss from "./ink/ink.css?raw";
import presentCss from "./present.css?raw";
import scrollCss from "./scroll.css?raw";

/** The declarations of the first rule whose selector list has `selector` in it. */
function rule(css: string, selector: string): string {
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const match of stripped.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if ((match[1] ?? "").split(",").some((part) => part.trim() === selector)) return match[2] ?? "";
  }
  return "";
}

describe("a show on a large screen", () => {
  it("has one unit for its tools that grows with the screen and never shrinks below a pixel", () => {
    expect(rule(presentCss, ".ks-show")).toMatch(/--ks-ui:\s*clamp\(1px,\s*[\d.]+vmin,\s*\d+px\)/);
  });

  it("draws the laser, the toolbar, its menu and the slide number in that unit, not in fixed pixels", () => {
    for (const selector of [".ks-show .ks-show-laser", ".ks-show .ks-show-toolbar", ".ks-show .ks-show-tool", ".ks-show .ks-show-menu", ".ks-show .reveal .slide-number"]) {
      const body = rule(presentCss, selector);
      expect(body, selector).toContain("var(--ks-ui)");
    }
    expect(rule(presentCss, ".ks-show .ks-show-laser")).toMatch(/width:\s*calc\(16 \* var\(--ks-ui\)\)/);
    expect(rule(presentCss, ".ks-show .ks-show-tool")).toMatch(/width:\s*calc\(32 \* var\(--ks-ui\)\)/);
    expect(rule(inkCss, ".ks-show .ks-ink-tools")).toContain("var(--ks-ui");
  });

  it("lets the scroll view's slides grow with the window past 960 px, and keeps 960 px for a small one", () => {
    expect(rule(scrollCss, ".ks-show-scroll-item")).toMatch(/max-width:\s*clamp\(960px,\s*90vw,\s*\d+px\)/);
    expect(rule(scrollCss, ".ks-show-scroll-head")).toMatch(/max-width:\s*clamp\(960px,/);
  });

  it("keeps the remote laser's glow in the slide's own units (the ink's view box is 1 wide), so it grows with the slide", () => {
    // A glow of 0.006 is 0.6% of the slide's width; pixels here would be a whole slide wide.
    expect(rule(inkCss, ".ks-ink-laser")).toMatch(/drop-shadow\(0 0 0\.006px/);
  });
});
