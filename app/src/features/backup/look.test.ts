// The sentence about what came in with a sync.

import { describe, expect, it } from "vitest";

import { describeSync } from "./look";

const NOTHING = { result: "synced" as const, brought: 0, files: 0, sent: 0, copies: [], setAside: [], captured: { notes: 0, lines: 0 } };

describe("what a sync brought", () => {
  it("names settings that both computers changed, since nothing else shows them", () => {
    expect(describeSync({ ...NOTHING, brought: 2, setAside: [".kasten/conflicts/202609281020/tags/book.yaml"] })).toContain("Settings changed on two computers");
    expect(describeSync({ ...NOTHING, brought: 2 })).toBe("Brought in 2 changes from another computer");
    expect(describeSync(NOTHING)).toBeNull();
    // What agents may do comes before everything else.
    expect(describeSync({ ...NOTHING, brought: 2, copies: ["a.md"], agentsFreer: true })).toContain("let agents do more");
  });
});
