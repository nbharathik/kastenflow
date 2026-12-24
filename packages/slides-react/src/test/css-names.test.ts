// A class name belongs to one style sheet. Two features that pick the same name change each other's looks, and only once both have been
// opened in a window, which is why nobody sees it in the feature they work on: opening Custom shows once cut the numbers of every chart.

import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const SRC = join(import.meta.dirname, "..");

/** Parts the frame of the editor or of a presentation places, and their own sheet draws. */
const PLACED = new Set(["ks-editor", "ks-menubar", "ks-toolbar", "ks-filmstrip", "ks-notes", "ks-menu-item", "ks-menu-heading", "ks-show", "ks-presenter", "ks-pv-now"]);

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
  expect([...owners].filter(([name, used]) => used.length > 1 && !PLACED.has(name))).toEqual([]);
});
