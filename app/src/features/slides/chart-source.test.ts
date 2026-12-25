import { beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { chartSource } from "./chart-source";

const page = (title: string, points: string) => `---\ntitle: ${title}\ntags: [task]\nprops:\n  points: ${points}\n---\nBody\n`;

beforeEach(() => localStorage.clear());

it("gives the pages with a tag as a table, titles first, and null when no page has it", async () => {
  const vault = new MemoryVault({ "library/b.md": page("Book", "10"), "library/a.md": page("Air", "3"), "library/c.md": "---\ntitle: Other\n---\nNo tag\n" });
  await useWorkspace.getState().connect({ client: vault });
  const { chartTags } = chartSource(vault);
  expect(await chartTags.list()).toContainEqual({ tag: "task", count: 2 });
  const table = await chartTags.read("Task");
  const points = table!.columns.indexOf("points");
  expect(table!.columns[0]).toBe("Title");
  expect(table!.rows.map((row) => [row[0], row[points]])).toEqual([["Air", "3"], ["Book", "10"]]);
  expect(await chartTags.read("gone")).toBeNull();
});
