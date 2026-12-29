import { describe, expect, it } from "vitest";

import { MemoryVault } from "./memory-vault";

const PAGE = "projects/trip/_project.md";
const PLAN = "projects/trip/pages/plan.md";
const BOARD = "projects/trip/boards/map.canvas";
const DECK = "projects/trip/decks/talk.deck";

const SEED = {
  [PAGE]: "---\nid: 01TRIP\ntitle: Seaside trip\ntype: project\n---\nOur week.\n",
  [PLAN]: "---\nid: 01PLAN\ntitle: Plan\ntype: page\n---\nTrain at nine.\n",
  "projects/trip/journal/2026/2026-09-24.md": "---\ntitle: 2026-09-24\ntype: journal\n---\nRain.\n",
  "library/packing.md": "---\nid: 01PACK\ntitle: Packing\ntype: page\nparent: 01PLAN\n---\nShoes.\n",
  "library/other.md": "---\ntitle: Other\ntype: page\n---\nStays.\n",
  [BOARD]: JSON.stringify({ nodes: [{ id: "a", type: "file", file: PLAN, x: 0, y: 0, width: 200, height: 100 }], edges: [] }),
  [DECK]: '{"format":"kasten-deck","formatVersion":1,"title":"Talk","slides":[]}\n',
};

const paths = async (vault: MemoryVault) => [...(await vault.list()).map((n) => n.path), ...(await vault.boards()).map((b) => b.path), ...(await vault.decks()).map((d) => d.path)].sort();

describe("a project in the preview's trash, as in the core", () => {
  it("goes whole, is one row with its counts, and comes back as it was", async () => {
    const vault = new MemoryVault(SEED);
    expect(await vault.projectContents(PAGE)).toEqual({ pages: 3, boards: 1, decks: 1, diagrams: 0, files: 0 });
    const trashed = await vault.trash(PAGE);
    expect(await paths(vault)).toEqual(["library/other.md"]);
    expect((await vault.listTrash()).map((t) => [t.title, t.inside, t.project])).toEqual([["Seaside trip", 3, { pages: 3, boards: 1, decks: 1, diagrams: 0, files: 0 }]]);
    expect((await vault.restore(trashed)).meta.path).toBe(PAGE);
    expect(await paths(vault)).toEqual(Object.keys(SEED).sort());
    for (const [path, text] of Object.entries(SEED)) if (path.endsWith(".md")) expect((await vault.read(path)).text).toBe(text);
    expect(await vault.listTrash()).toEqual([]);
  });

  it("comes back beside another project that took its folder, its board showing its own page", async () => {
    const vault = new MemoryVault(SEED);
    const trashed = await vault.trash(PAGE);
    const other = await vault.create({ kind: "project", title: "Trip", date: "2026-09-28", project: null });
    expect(other.meta.path).toBe(PAGE);
    expect((await vault.restore(trashed)).meta.path).toBe("projects/trip-2/_project.md");
    expect((await vault.read(PAGE)).text).toBe(other.text);
    expect((await vault.board("projects/trip-2/boards/map.canvas")).nodes.map((n) => n.file)).toEqual(["projects/trip-2/pages/plan.md"]);
  });

  it("goes back into a folder left without its project, beside what is there", async () => {
    const when = "20260924T080000Z";
    const trash = Object.fromEntries([PAGE, PLAN].map((original) => [`.trash/${when}/${original}`, { text: SEED[original as typeof PLAN], when, original }]));
    const saved = JSON.stringify({ files: { [PLAN]: { text: "# A newer plan\n", modified: 0 } }, trash });
    const vault = new MemoryVault({}, { load: () => saved, save: () => {} });
    expect((await vault.restore(`.trash/${when}/${PAGE}`)).meta.path).toBe(PAGE);
    expect((await vault.read(PLAN)).text).toBe("# A newer plan\n");
    expect((await vault.read("projects/trip/pages/plan-2.md")).text).toBe(SEED[PLAN]);
  });
});
