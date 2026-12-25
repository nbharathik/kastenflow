import { expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { pageRows } from "./page-rows";

const kinds = ["page"];

it("lists the pages opened lately first, leaves out the one it is asked from, and ends with a new page", async () => {
  const vault = new MemoryVault({
    "library/a.md": "---\ntitle: Apples\n---\n",
    "library/b.md": "---\ntitle: Bread\n---\n",
    "library/c.md": "---\ntitle: Rye bread\n---\n",
    "journal/2026/2026-10-01.md": "---\ntype: journal\n---\n",
  });
  const notes = await vault.list();
  const labels = (query: string, leave: string[] = [], canCreate = true) => pageRows(notes, ["library/c.md"], query, { kinds, leave, canCreate }).map((r) => r.label);
  expect(labels("")[0]).toBe("Rye bread");
  expect(labels("")).toHaveLength(3);
  expect(labels("", ["library/c.md"])).not.toContain("Rye bread");
  expect(labels(" bread ")).toEqual(["Bread", "Rye bread", "New page “bread”"]);
  expect(labels("bread", [], false)).toEqual(["Bread", "Rye bread"]);
});
