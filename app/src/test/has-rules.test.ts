// While a thing is dragged over a slide the page changes with every move of the pointer. A `:has()` rule on something that holds the slide, or
// one that looks past its element to what comes after it, makes the browser work out the whole window's styles again each time.

import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../..");
const sheets = ["app/src", "packages/slides-react/src"].flatMap((dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, encoding: "utf8" })
    // The styles written into an exported web page (`export/html-*.css`) are never in the app's window.
    .filter((name) => name.endsWith(".css") && !/[\\/]html-[\w-]+\.css$/.test(name))
    .map((name) => ({ file: relative(ROOT, join(ROOT, dir, name)), css: readFileSync(join(ROOT, dir, name), "utf8").replace(/\/\*[\s\S]*?\*\//g, "") })),
);
const having = (rule: RegExp) => sheets.flatMap(({ file, css }) => (css.match(rule) ?? []).map((hit) => `${file}: ${hit}`));

it("no rule asks what is in a pane, an editor or a stage", () => {
  expect(sheets.length).toBeGreaterThan(50);
  expect(having(/\.(?:kasten-pane|ks-host|ks-editor|ks-stage|ks-page|ks-page-wrap)(?![\w-])[^\s,>+~{]*:has\(/g)).toEqual([]);
});

it("no rule of the bars above a slide looks at what comes after an element, or for the button that lists what is beside a page", () => {
  expect(having(/\.(?:ks|ui-panebar)-[\w-]+:has\(\s*[~+]/g)).toEqual([]);
  expect(having(/\.ui-panebar-slot:has\(/g)).toEqual([]);
});
