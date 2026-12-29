// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

import { presentingKeys } from "./presenting-keys.ts";

it("the guide to presenting names every key of a show", () => {
  const guide = readFileSync(join(import.meta.dirname, "../../../../../docs/presenting.md"), "utf8");
  const table = guide.split("\n").flatMap((line) => /^\| (.+?) \| .+ \|$/.exec(line)?.slice(1) ?? []);
  const said = (key: string): string => key.replace("Shift ", "Shift+");
  for (const { keys, presenterOnly } of presentingKeys()) {
    const names = keys.split(/\s{2,}/).map(said);
    // The timer's keys are the presenter view's, and named in its own part.
    if (presenterOnly) expect(names.every((name) => guide.includes(`**${name}**`)), keys).toBe(true);
    else expect(table.some((cell) => names.every((name) => name.split(" ").every((part) => cell.split(" ").includes(part)))), keys).toBe(true);
  }
});
