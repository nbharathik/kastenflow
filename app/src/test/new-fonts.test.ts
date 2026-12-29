// The fonts' style sheets bring only the format every window loads into the installers (new-fonts.ts).

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { expect, it } from "vitest";

import { newFonts, newestOnly } from "../../new-fonts";

const slides = createRequire(join(import.meta.dirname, "../../../packages/slides-react/package.json"));

it("keeps only the .woff2 of a face that has one", () => {
  expect(newestOnly("url(./files/lato-400.woff2) format('woff2'), url(./files/lato-400.woff) format('woff')")).toBe("url(./files/lato-400.woff2) format('woff2')");
  expect(newestOnly('url(a.woff2)format("woff2"),url(a.woff)format("woff"),url(a.ttf)format("truetype")')).toBe('url(a.woff2)format("woff2")');
});

it("keeps what a face without a .woff2 has, a font of the computer, and a font written into the style", () => {
  for (const src of ["url(a.woff) format('woff'), url(a.ttf) format('truetype')", "url(a.ttf)", "local('Arial')"]) expect(newestOnly(src)).toBe(src);
  expect(newestOnly("local('Inter'), url(data:font/woff2;base64,AA==) format('woff2'), url(a.woff) format('woff')")).toBe("local('Inter'), url(data:font/woff2;base64,AA==) format('woff2')");
});

it("touches only the rules of fonts", () => {
  const rule = (name: string) => ({ prop: "src", value: "url(a.woff2) format('woff2'), url(a.woff) format('woff')", parent: { type: "atrule", name } });
  const face = rule("font-face");
  const other = rule("supports");
  newFonts.Declaration(face);
  newFonts.Declaration(other);
  expect(face.value).toBe("url(a.woff2) format('woff2')");
  expect(other.value).toContain("a.woff)");
});

it("reads the style sheets as their packages write them", () => {
  for (const file of ["@fontsource/carlito/latin-400.css", "katex/dist/katex.min.css"]) {
    const css = readFileSync(slides.resolve(file), "utf8");
    const sources = [...css.matchAll(/src:([^;}]+)/g)].map((m) => m[1]!.trim());
    expect(sources.length).toBeGreaterThan(0);
    for (const src of sources) expect(newestOnly(src)).toMatch(/^url\([^)]+\.woff2\)\s*format\(["']woff2["']\)$/);
  }
});
