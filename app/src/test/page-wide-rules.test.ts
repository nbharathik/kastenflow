// No style rule may have the browser look at a whole page again for each letter
// or line typed in it, whatever small part of the window it is meant for. Two
// kinds do, and a long page has thousands of elements:
//
// - One that ends in a tag under a `:has()` (`.row:has(.open) > span`): every
//   element of that tag is worked out anew. It names its element by a class.
// - One that ends in `* + *` or `* ~ *`: everything after a new element is worked
//   out anew, wherever that is. `:where(:not(:first-child))` says the same.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const ROOT = [process.cwd(), join(process.cwd(), "..")].find((dir) => existsSync(join(dir, "packages")))!;

function sheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (name === "node_modules" || name === "dist") return [];
    if (statSync(path).isDirectory()) return sheets(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

/** `text` cut at the characters of `at` that stand in no bracket. */
function cut(text: string, at: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const char of text) {
    if ("([".includes(char)) depth++;
    if (")]".includes(char)) depth--;
    if (depth === 0 && at.includes(char)) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** The selectors of a sheet that end in any element after any other, or have a bare tag after a `:has()`. */
function costly(css: string): string[] {
  return [...css.replace(/\/\*[^]*?\*\//g, "").matchAll(/([^{};]+)\{/g)]
    .flatMap((rule) => cut(rule[1]!, ","))
    .filter((selector) => {
      if (/\*\s*[+~]\s*\*$/.test(selector)) return true;
      const steps = cut(selector, " \n>+~");
      const has = steps.findLastIndex((step) => step.includes(":has("));
      return has >= 0 && steps.slice(has + 1).some((step) => !/[.#[&]/.test(step));
    });
}

it("knows such a rule", () => {
  expect(costly(".a:has(.b, > .c) > span, .a:has(.b) .d { x: y } .a:has(p) { x: y } @media print { .a:has(.b):hover em, .a > b { x: y } } .a { & > * + * { x: y } }")).toEqual([".a:has(.b, > .c) > span", ".a:has(.b):hover em", "& > * + *"]);
});

it("is in no style sheet of the app or the slide editor", () => {
  const found = [join(ROOT, "app", "src"), join(ROOT, "packages", "slides-react")].flatMap(sheets).flatMap((path) => costly(readFileSync(path, "utf8")).map((rule) => `${relative(ROOT, path)}: ${rule}`));
  expect(found).toEqual([]);
});
