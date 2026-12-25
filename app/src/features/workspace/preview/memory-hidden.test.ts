// "Hide from AI" in the browser preview's vault weighs the choices as the core does: the nearest one wins.

import { describe, expect, it } from "vitest";

import { MemoryVault } from "./memory-vault";

const note = (id: string, extra = "") => `---\nid: ${id}\ntitle: ${id}\n${extra}---\nText.\n`;

const vaultOf = (extra: Record<string, string> = {}) =>
  new MemoryVault({
    "projects/trip/_project.md": note("TRIP", "type: project\n"),
    "projects/trip/plan.md": note("PLAN"),
    "library/top.md": note("TOP"),
    "library/sub.md": note("SUB", "parent: TOP\n"),
    "library/deep.md": note("DEEP", "parent: SUB\n"),
    "Areas/Health/sleep.md": note("SLEEP"),
    "Areas/work.md": note("WORK"),
    ...extra,
  });
const hidden = async (vault: MemoryVault) => (await vault.hiddenFromAi()).paths.toSorted();

describe("what is hidden from AI in the preview's vault", () => {
  it("is nothing at first, and only the page when a page says so", async () => {
    const vault = vaultOf();
    expect(await vault.hiddenFromAi()).toEqual({ choices: {}, paths: [] });
    const back = await vault.setHiddenFromAi("Areas/work.md", true);
    expect(back?.text).toContain("\nhidden_from_ai: true\n");
    expect(back?.meta.hiddenFromAi).toBe(true);
    expect(await vault.hiddenFromAi()).toEqual({ choices: { "Areas/work.md": true }, paths: ["Areas/work.md"] });
  });

  it("takes sub-pages along, and a page's own choice wins over the pages it is in", async () => {
    const vault = vaultOf();
    await vault.setHiddenFromAi("library/top.md", true);
    expect(await hidden(vault)).toEqual(["library/deep.md", "library/sub.md", "library/top.md"]);
    await vault.setHiddenFromAi("library/sub.md", false);
    expect(await hidden(vault)).toEqual(["library/top.md"]);
  });

  it("hides all of a project by its page, asked by the page or the folder; the page keeps the choice", async () => {
    const vault = vaultOf();
    await vault.createBoard("Map", "trip");
    const note = await vault.setHiddenFromAi("projects/trip", true);
    expect(note?.meta.path).toBe("projects/trip/_project.md");
    expect(await hidden(vault)).toEqual(["projects/trip/_project.md", "projects/trip/boards/map.canvas", "projects/trip/plan.md"]);
    // The board is shown all the same; the settings keep that, and None forgets it.
    expect(await vault.setHiddenFromAi("projects/trip/boards/map.canvas", false)).toBeNull();
    expect(await hidden(vault)).not.toContain("projects/trip/boards/map.canvas");
    await vault.setHiddenFromAi("projects/trip/boards/map.canvas", null);
    expect(await hidden(vault)).toContain("projects/trip/boards/map.canvas");
    expect((await vault.hiddenFromAi()).choices).toEqual({ "projects/trip/_project.md": true });
  });

  it("goes by the innermost folder with a choice, and pages above a page come before folders", async () => {
    const vault = vaultOf({ "Areas/child.md": note("CHILD", "parent: TOP\n") });
    await vault.setHiddenFromAi("Areas", true);
    await vault.setHiddenFromAi("Areas/Health", false);
    expect(await hidden(vault)).toEqual(["Areas/child.md", "Areas/work.md"]);
    await vault.setHiddenFromAi("library/top.md", false);
    expect(await hidden(vault)).toEqual(["Areas/work.md"]);
  });

  it("reads any choice that is not plainly a no as hidden, and leaves the rest of the page alone", async () => {
    const vault = vaultOf({ "library/slip.md": note("SLIP", "hidden_from_ai: ture\n"), "library/no.md": note("NO", "hidden_from_ai: 'no'\n") });
    expect(await vault.hiddenFromAi()).toEqual({ choices: { "library/slip.md": true, "library/no.md": false }, paths: ["library/slip.md"] });
    const text = (await vault.setHiddenFromAi("library/slip.md", null))!.text;
    expect(text).not.toContain("hidden_from_ai");
    expect(text).toContain("title: SLIP\n");
  });

  it("refuses a path with nothing there, and counts a setting as a change", async () => {
    const vault = vaultOf();
    await expect(vault.setHiddenFromAi("Nowhere", true)).rejects.toThrow("No note at Nowhere");
    const before = await vault.revision();
    await vault.setHiddenFromAi("Areas", true);
    const after = await vault.revision();
    expect(after.all).toBeGreaterThan(before.all);
    expect(after.notes).toBe(before.notes);
  });

  it("keeps a hidden diagram hidden under a new name", async () => {
    const vault = vaultOf();
    const path = await vault.createDiagram("Secret", null);
    await vault.setHiddenFromAi(path, true);
    const moved = await vault.renameDiagram(path, "Other");
    expect(await hidden(vault)).toEqual([moved.path]);
  });
});
