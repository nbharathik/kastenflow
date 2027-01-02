// A class belongs to one feature. The stylesheets of the app are loaded as its parts are opened, and stay: when two features style one name,
// the second changes what the first has drawn, and a gallery looks different once a whiteboard was open.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { expect, it } from "vitest";

const SRC = [join(process.cwd(), "src"), join(process.cwd(), "app/src")].find((dir) => existsSync(join(dir, "features")))!;

/** Documents of their own: a published page, an exported one. */
const APART = ["features/publish/site", "features/export", "smart-kit"];

/** Two features that style the same thing on purpose. */
const SHARED: Record<string, string> = {
  "kasten-page-editor": "changes only gives it the two colours that what is new and what is gone are drawn in",
};

function sheets(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return APART.includes(relative(SRC, path).replaceAll("\\", "/")) ? [] : sheets(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

/** The classes a sheet styles for themselves, wherever they stand: `.x`, `.x:hover`, but not `.x.is-open`, `.mine .x` or what is only for paper or forced colours. */
function named(css: string): string[] {
  const text = css.replace(/\/\*[^]*?\*\//g, "");
  const names: string[] = [];
  const open: string[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (char === "{") {
      const head = text.slice(from, i).trim();
      if (open.every((one) => one.startsWith("@") && !/print|forced-colors/.test(one))) {
        for (const selector of head.split(/,(?![^(]*\))/)) {
          const bare = /^\.([a-z][\w-]*)(?:::?[a-z-]+)*$/i.exec(selector.trim());
          if (bare) names.push(bare[1]!);
        }
      }
      open.push(head);
    } else if (char === "}") open.pop();
    if ("{};".includes(char)) from = i + 1;
  }
  return names;
}

/** `features/tags`, `shell`, or `app` for what every part has. */
const partOf = (path: string) => {
  const steps = relative(SRC, path).replaceAll("\\", "/").split("/");
  return steps[0] === "features" ? `features/${steps[1]}` : steps.length > 1 ? steps[0]! : "app";
};

it("knows the classes a sheet styles for themselves", () => {
  const css = "@layer a { .one, .two:hover, .three.is-open, .mine .four { color: red; .five { color: red } } } @media print { .six { color: red } } .seven:is(.a, .b) { } .eight::after { }";
  expect(named(css)).toEqual(["one", "two", "eight"]);
});

it("gives no class to two features", () => {
  const parts = new Map<string, Set<string>>();
  for (const sheet of sheets(SRC)) {
    for (const name of named(readFileSync(sheet, "utf8"))) parts.set(name, (parts.get(name) ?? new Set()).add(partOf(sheet)));
  }
  expect(parts.size).toBeGreaterThan(1000);
  const twice = [...parts].filter(([name, of]) => of.size > 1 && !(name in SHARED)).map(([name, of]) => `${name}: ${[...of].join(", ")}`);
  expect(twice).toEqual([]);
});
