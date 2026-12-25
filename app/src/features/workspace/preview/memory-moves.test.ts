// Text that moves between pages in the preview vault, as move_blocks has it.

import { describe, expect, it } from "vitest";

import { MemoryVault } from "./memory-vault";

const PLAN = "library/plan.md";
const GOAL = "library/goal.md";
const seed = (body: string) => ({
  [PLAN]: `---\ntitle: Plan\ntype: page\n---\n${body}`,
  [GOAL]: "---\ntitle: Goal\ntype: page\n---\nGoal\r\n",
  "library/reader.md": "---\ntitle: Reader\ntype: page\n---\n[[Plan#Two]] [[Plan]]\n",
});

describe("blocks that move, in the preview", () => {
  it("go to the end of a page, a link in their place and links going along", async () => {
    const v = new MemoryVault(seed("One\n\n## Two\n\nThree\n"));
    const { hash } = await v.read(PLAN);
    const moved = await v.moveBlocks(PLAN, hash, { from: 2, to: 2 }, { path: GOAL });
    expect(moved.note.text).toMatch(/\nOne\n\n\[\[Goal\]\]\n\nThree\n$/);
    expect((await v.read(GOAL)).text).toMatch(/Goal\r\n\r\n## Two\r\n$/);
    expect((await v.read("library/reader.md")).text).toMatch(/\[\[Goal#Two\]\] \[\[Plan\]\]\n$/);
    expect(moved.relinked).toEqual(["library/reader.md"]);
    expect(moved.commit).toBeNull();
  });

  it("become a sub-page, an item of a list leaving an item", async () => {
    const v = new MemoryVault(seed("- a\n  - b\n    - c\n- d\n"));
    const { hash } = await v.read(PLAN);
    const moved = await v.moveBlocks(PLAN, hash, { from: 1, to: 2 }, { title: "B" });
    expect(moved.note.text).toMatch(/\n- a\n {2}- \[\[B\]\]\n- d\n$/);
    expect((await v.read(moved.page.path)).text).toMatch(/\n- b\n {2}- c\n$/);
    expect(moved.page.parent).toBe(moved.note.meta.id);
  });

  it("stay where they are when the page changed since", async () => {
    const v = new MemoryVault(seed("One\n"));
    await expect(v.moveBlocks(PLAN, "old", { from: 0, to: 0 }, { path: GOAL })).rejects.toThrow("changed");
    expect((await v.read(GOAL)).text).toMatch(/Goal\r\n$/);
  });
});
