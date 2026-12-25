// A class name belongs to one style sheet. Two features that pick the same name change each other's looks, and only once both have been
// opened in a window, which is why nobody sees it in the feature they work on: opening Custom shows once cut the numbers of every chart.

import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

const FRAME = "the editor's frame gives it its place, its own sheet its looks";
const SHOW = "the frame of a presentation gives it its place, its own sheet its looks";

/** The names two sheets share on purpose, each with why. */
const SHARED: Readonly<Record<string, string>> = {
  "ks-editor": "each part sets the variables it needs on the editor's root",
  "ks-menubar": FRAME,
  "ks-toolbar": FRAME,
  "ks-filmstrip": FRAME,
  "ks-notes": FRAME,
  "ks-menu-item": "the menus of the bar and the menus of a right click are drawn alike",
  "ks-menu-heading": "the menus of the bar and the menus of a right click are drawn alike",
  "ks-show": SHOW,
  "ks-presenter": SHOW,
  "ks-pv-now": SHOW,
};

/** The classes a sheet has a rule of their own for (`.a {`, not `.b .a {`). */
function ownClasses(css: string): Set<string> {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{/g);
  return new Set([...rules].flatMap(([, selectors = ""]) => selectors.split(",").flatMap((selector) => /^\s*\.([\w-]+)\s*$/.exec(selector)?.[1] ?? [])));
}

it("no class name is used by two style sheets", () => {
  const sheets = readdirSync(SRC, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".css"));
  expect(sheets.length).toBeGreaterThan(20);
  const owners = new Map<string, string[]>();
  for (const sheet of sheets) for (const name of ownClasses(readFileSync(join(SRC, sheet), "utf8"))) owners.set(name, [...(owners.get(name) ?? []), relative(SRC, join(SRC, sheet))]);
  expect([...owners].filter(([name, used]) => used.length > 1 && !(name in SHARED))).toEqual([]);
});
