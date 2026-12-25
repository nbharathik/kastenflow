import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { STARTERS } from "./starters";

// The program has the same examples and is held to the same file (starters.rs).
const SHARED = join(import.meta.dirname, "../../../../fixtures/automations/starters.json");

describe("the examples to start from", () => {
  it("are the ones the program knows, word for word", () => {
    expect(STARTERS.map(({ id, line, draft }) => ({ id, line, draft }))).toEqual(JSON.parse(readFileSync(SHARED, "utf8")));
  });
});
