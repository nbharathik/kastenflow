// The preview's projects: one of every sort, with days that are always right.

import { expect, it } from "vitest";

import { dayFrom } from "../../../lib/dates";
import { MemoryVault } from "./memory-vault";
import { projectSamples } from "./samples-projects";

const NOW = new Date(2026, 4, 20, 12).getTime();

it("shows projects that are due, late, quiet, paused and done, changed over weeks", async () => {
  const { files, times } = projectSamples(NOW);
  const vault = new MemoryVault(files, undefined, () => NOW, times);
  const list = await vault.projectSummaries(dayFrom(0, new Date(NOW)));
  const by = new Map(list.map((p) => [p.folder, p]));
  expect(list).toHaveLength(8);
  expect(list.map((p) => p.status).sort()).toEqual(["Active", "Active", "Active", "Active", "Active", "Active", "Done", "Paused"]);
  expect(by.get("river-report")!.standing).toEqual({ state: "At risk", text: "Two of the maps are still missing", day: "2026-05-18" });
  expect(by.get("garden-wall")!.checklist).toEqual({ open: 3, done: 2, overdue: 2 });
  expect((await vault.list()).find((n) => n.path === "projects/reading-room/_project.md")!.props).toMatchObject({ paused_until: "2026-06-30", paused_for: "waiting for the lease" });
  expect(by.get("bird-count")!.checklist.open).toBe(0);
  const days = list.map((p) => Math.round((NOW - p.latest!.modified) / 86_400_000));
  expect(new Set(days).size).toBeGreaterThan(5);
  expect(Math.max(...days)).toBe(29);
});

it("takes a board as changed now once it says something else", async () => {
  const { files, times } = projectSamples(NOW);
  const vault = new MemoryVault(files, undefined, () => NOW, times);
  const at = async () => (await vault.boards()).find((b) => b.path === "projects/kitchen/boards/floor-plan.canvas")!.modified;
  expect(await at()).toBe(NOW - 12 * 86_400_000);
  await vault.addSticky("projects/kitchen/boards/floor-plan.canvas", "Where does the bin go?");
  expect(await at()).toBe(NOW);
});
