import { expect, test } from "vitest";

import { MemoryVault } from "./memory-vault";

const page = (id: string, title: string, body: string, more = "") => `---\nid: ${id}\ntitle: ${title}\ntype: page\n${more}---\n${body}`;
const FILES = {
  "projects/trip/_project.md": "---\nid: t\ntitle: Trip\ntype: project\n---\n",
  "projects/trip/pages/budget.md": page("a", "Budget", "Trains and hotels.\r\n\r\nkept: as it is\n"),
  "projects/trip/pages/budget-2.md": page("b", "Budget 2", "Meals.\n", "odd: [1,2 ]\n"),
  "projects/trip/pages/empty.md": page("c", "Empty", ""),
  "projects/trip/pages/untitled.md": page("d", "Untitled", "# Packing list\n\nSocks. See [[Budg]].\n"),
};
const texts = async (vault: MemoryVault) => Object.fromEntries(await Promise.all((await vault.list()).map(async (note) => [note.path, (await vault.read(note.path)).text])));

test("only what is ticked is applied, and one undo restores every byte", async () => {
  const vault = new MemoryVault(FILES);
  const before = await texts(vault);
  const { plan, stands } = await vault.tidyProject("trip");
  expect(stands.every((stand) => stand.refused === null)).toBe(true);
  expect(plan.changes.map((change) => change.do)).toEqual(["trash", "merge", "rename", "fix_link"]);
  const done = await vault.applyPlan({ plan }, plan.changes.filter((change) => change.do !== "trash").map((change) => change.id));
  expect(done.trashed.map((one) => one.title)).toEqual(["Budget 2"]);
  const after = await texts(vault);
  expect(after["projects/trip/pages/empty.md"]).toBe(before["projects/trip/pages/empty.md"]);
  expect(after["projects/trip/pages/budget.md"]).toContain("Meals.");
  expect(after["projects/trip/pages/packing-list.md"]).toContain("[[Budget]]");
  await vault.undoCommit(done.commit!);
  expect(await texts(vault)).toEqual(before);
  expect(await vault.listTrash()).toEqual([]);
});

test("a page that changed since is left alone and named", async () => {
  const vault = new MemoryVault(FILES);
  const { plan } = await vault.tidyProject("trip");
  await vault.append("projects/trip/pages/empty.md", "Not empty any more.");
  const done = await vault.applyPlan({ plan }, plan.changes.map((change) => change.id));
  expect(done.left).toEqual([{ id: plan.changes[0]!.id, why: "“Empty” changed since the plan was made" }]);
  expect((await vault.read("projects/trip/pages/empty.md")).text).toContain("Not empty any more.");
});
