// Every stylesheet that puts rules in a cascade layer names the layers' order first. The first sheet the page loads that names a
// layer fixes the order for all of them; a component's own sheet can load before styles.css, and if it opened
// `@layer components` alone, Tailwind's base reset would win over every kit control.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const ORDER = "@layer theme, base, crepe, components, utilities;";

function cssFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return cssFiles(path);
    return name.endsWith(".css") ? [path] : [];
  });
}

describe("cascade layers", () => {
  it("are put in order by any sheet that uses one", () => {
    const wrong = cssFiles(ROOT)
      .filter((file) => /^@layer [\w-]+\s*\{/m.test(readFileSync(file, "utf8")))
      .filter((file) => {
        const text = readFileSync(file, "utf8");
        const order = text.indexOf(ORDER);
        const first = text.search(/^@layer [\w-]+\s*\{/m);
        return order < 0 || order > first;
      })
      .map((file) => relative(ROOT, file));
    expect(wrong).toEqual([]);
  });
});
