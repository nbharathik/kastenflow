// An animation put on a page from the chat: where it goes, and that Undo leaves the page as it was.

import { beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { keepOnPage } from "./keep";
import { addToPage, headingMeant, headingsOf } from "./on-page";
import { found, programSaying } from "./testing";

const PAGE = "library/search.md";
const OTHER = "library/other.md";
const TEXT = "---\nid: a1\ntype: page\ntitle: Search\n---\n\nIntro\n\n## Binary search\n\nHalf goes.\n\n```\n# not a heading\n```\n\n## Other\n\nEnd\n";
let vault: MemoryVault;
const text = async () => (await vault.read(PAGE)).text;
const body = async () => (await text()).split("---\n").slice(2).join("---\n");
const made = { settings: { title: "Look [up]" }, code: programSaying("Look up"), still: null, result: found(0), rounds: 0 };

beforeEach(() => {
  vault = new MemoryVault({ [PAGE]: TEXT, [OTHER]: TEXT.replace("id: a1", "id: a2") });
  useWorkspace.setState({ client: vault, toasts: [] });
});

it("knows which heading is meant", () => {
  const headings = headingsOf(TEXT);
  expect(headings).toEqual(["Binary search", "Other"]);
  expect(headingMeant("make an animation of a binary search and put it under “Binary Search”", headings, null)).toBe("Binary search");
  expect(headingMeant("how a binary search works", headings, null)).toBeNull();
  expect(headingMeant("put it under this heading", headings, "Other")).toBe("Other");
  expect(headingMeant("put it under this heading", headings, null)).toBeNull();
  expect(headingMeant("a pendulum", headings, "Other")).toBeNull();
});

it("goes under the heading, and Undo takes back the picture and the file", async () => {
  const before = await body();
  const path = await keepOnPage(made, PAGE, "put it under Binary search", null);
  const now = await body();
  expect(now).toContain(`\n\n![Look \\[up\\]](<../${path}>)\n\n## Other`);
  expect(await vault.animations()).toHaveLength(1);
  const undo = useWorkspace.getState().toasts.at(-1)!.action!;
  expect(undo.label).toBe("Undo");
  await undo.run();
  expect(await body()).toBe(before);
  expect(await vault.animations()).toEqual([]);
});

it("Undo leaves what was written since", async () => {
  const { takeOut } = await addToPage(vault, PAGE, "assets/a.animation.svg", "A");
  const read = await vault.read(PAGE);
  await vault.saveBody(PAGE, (await body()).replace("Intro", "Intro, longer"), read.hash);
  await takeOut();
  const now = await body();
  expect(now).toContain("Intro, longer");
  expect(now).not.toContain("a.animation.svg");
});

it("a file made for a page that cannot take it does not stay", async () => {
  await expect(keepOnPage(made, "library/gone.md", "", null)).rejects.toThrow();
  expect(await vault.animations()).toEqual([]);
});

it("Undo of one place leaves the file while another place shows it", async () => {
  const path = await keepOnPage(made, PAGE, "under Other", null);
  const first = useWorkspace.getState().toasts.at(-1)!.action!;
  expect(await keepOnPage(made, OTHER, "", null, path)).toBe(path);
  const second = useWorkspace.getState().toasts.at(-1)!.action!;
  await first.run();
  expect(await vault.animations()).toHaveLength(1);
  await second.run();
  expect(await vault.animations()).toEqual([]);
});

it("a file that was changed since is not taken for this one", async () => {
  const path = await keepOnPage(made, PAGE, "", null);
  const doc = await vault.animation(path);
  await vault.editAnimation(path, { code: programSaying("Mine") }, doc.hash);
  expect(await keepOnPage(made, PAGE, "", null, path)).not.toBe(path);
  expect((await vault.animation(path)).text).toContain("Mine");
});
