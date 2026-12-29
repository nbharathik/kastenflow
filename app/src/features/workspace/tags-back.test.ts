import { expect, it } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { tagsBack } from "./tags-back";

const PATH = "library/a.md";

/** The tags of a page that had `was`, lost `gone`, was changed by `since`, and got them back. */
async function after(was: string[], gone: string[], since: [string[], string[]] = [[], []]): Promise<string[]> {
  const vault = new MemoryVault({ [PATH]: `---\ntags: [${was.join(", ")}]\n---\nText\n` });
  await vault.setTags(PATH, [], gone);
  const { meta } = await vault.setTags(PATH, ...since);
  return (await vault.setTags(PATH, ...tagsBack(was, meta.tags, gone))).meta.tags;
}

it("puts tags back at the places they had", async () => {
  expect(await after(["a", "b", "c"], ["a"])).toEqual(["a", "b", "c"]);
  expect(await after(["a", "b", "c", "d"], ["d", "b"])).toEqual(["a", "b", "c", "d"]);
});

it("keeps what was changed since: a new tag stays, one taken off does not come back", async () => {
  expect(await after(["a", "b", "c"], ["a"], [["new"], ["c"]])).toEqual(["new", "a", "b"]);
});

it("never takes a tag off that the vault would not write again as it is", () => {
  expect(tagsBack(["a", "odd [one]"], ["odd [one]"], ["a"])).toEqual([["a"], []]);
});
