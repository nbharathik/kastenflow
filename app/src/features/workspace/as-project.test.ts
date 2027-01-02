// A page with pages inside it is a project: it becomes one as the first page
// goes inside it, what is open and what is being written follow it, and Undo
// makes it the page it was while nothing else is in it.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { homeIn, roomInside, toBeProject } from "./as-project";
import { putInside } from "./placing";
import { MemoryVault } from "./preview/memory-vault";
import { putBeside } from "./put-beside";
import { useWorkspace } from "./store";
import { derive } from "./store-layout";
import { initialLayout } from "./tabs";
import { rowsUnder } from "./tree";
import { forgetSteps, undoLast } from "./undo";

const VAULT = {
  "projects/garden/_project.md": "---\nid: G\ntitle: Garden\ntype: project\n---\n",
  "library/trip.md": "---\nid: T\ntitle: Trip\n---\nBy train.\n",
  "library/packing.md": "---\nid: P\ntitle: Packing\n---\nSocks.\n",
  // As an earlier version left them: a page of the library with pages inside it.
  "library/talk.md": "---\nid: K\ntitle: Talk\n---\n",
  "library/notes.md": "---\nid: N\ntitle: Notes\nparent: K\n---\n",
  "library/plan.md": "---\nid: L\ntitle: Plan\nparent: K\n---\n",
  "library/home.md": "---\nid: H\ntitle: Home\nprops:\n  home: true\n---\n",
};

let vault: MemoryVault;
const ws = () => useWorkspace.getState();
const files = async () => Object.fromEntries(await Promise.all((await vault.list()).map(async ({ path }) => [path, (await vault.read(path)).text])));
const at = (title: string) => ws().notes.find((n) => n.title === title)!;

beforeEach(async () => {
  localStorage.clear();
  forgetSteps();
  vault = new MemoryVault(VAULT);
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  await ws().connect({ client: vault });
});

describe("the page that becomes a project", () => {
  it("is the one all of them are in, and none in a project, in another folder or where Home is", () => {
    const { notes } = ws();
    expect(toBeProject(notes, "library/trip.md")?.path).toBe("library/trip.md");
    expect(toBeProject(notes, "library/notes.md")?.path).toBe("library/talk.md");
    for (const path of ["library/home.md", "projects/garden/_project.md", "nowhere.md"]) expect(toBeProject(notes, path)).toBeNull();
  });

  it("is made once, also when two pages go inside it at the same time, and its tab follows it", async () => {
    ws().openPath("library/trip.md");
    const made = vi.spyOn(vault, "pageToProject");
    expect(await Promise.all([roomInside("library/trip.md"), roomInside("library/trip.md")])).toEqual(Array(2).fill("projects/trip/_project.md"));
    expect(made).toHaveBeenCalledTimes(1);
    expect(ws().place.path).toBe("projects/trip/_project.md");
    // It says nothing: to the person it is the page it was.
    expect(ws().toasts).toEqual([]);
  });

  it("stays a page where the core says so, and holds its pages as it is", async () => {
    vi.spyOn(vault, "pageToProject").mockRejectedValue(new Error("This page stays a page"));
    expect(await homeIn(at("Trip"))).toEqual({ parent: "library/trip.md" });
    expect(ws().toasts).toEqual([]);
  });
});

describe("a new page inside a page", () => {
  it("makes it a project with its first word, not before", async () => {
    ws().newPage({ parent: "library/trip.md" });
    const draft = ws().place.path!;
    expect(at("Trip").path).toBe("library/trip.md");
    await ws().client!.saveBody(draft, "Oslo first.", "draft");
    expect(at("Trip")).toMatchObject({ path: "projects/trip/_project.md", kind: "project", project: "trip" });
    expect(ws().place.path).toMatch(/^projects\/trip\/pages\//);
  });

  it("finds its page also when that became a project in the meantime", async () => {
    ws().newPage({ parent: "library/trip.md" });
    const draft = ws().place.path!;
    await roomInside("library/trip.md");
    const { note } = await ws().client!.saveBody(draft, "Oslo first.", "draft");
    expect(note.meta).toMatchObject({ project: "trip", parent: "T" });
  });
});

describe("a page put inside another", () => {
  it("makes that one a project, and one Undo takes both back", async () => {
    const before = await files();
    ws().openPath("library/trip.md");
    await putInside("library/packing.md", "library/trip.md");
    expect(ws().toasts.map((t) => t.text)).toEqual(["Put “Packing” in “Trip”"]);
    expect(at("Packing")).toMatchObject({ path: "projects/trip/pages/packing.md", parent: "T" });
    await undoLast();
    expect(await files()).toEqual(before);
    expect([at("Trip").kind, ws().place.path]).toEqual(["page", "library/trip.md"]);
  });

  it("stays a project by Undo once it holds something else", async () => {
    await putInside("library/packing.md", "library/trip.md");
    await ws().create({ kind: "page", title: "Later", project: "trip" }, false);
    await ws().toasts[0]!.action!.run();
    expect(at("Packing").path).toBe("library/packing.md");
    expect(at("Trip").path).toBe("projects/trip/_project.md");
  });

  it("goes to its place also where its new neighbours moved with their page", async () => {
    await putBeside("library/packing.md", "library/plan.md", true, "library/talk.md");
    expect(at("Packing").path).toBe("projects/talk/pages/packing.md");
    expect(at("Talk").childrenOrder).toEqual(["N", "L", "P"]);
    expect(rowsUnder(ws().notes, at("Talk")).map((n) => n.title)).toEqual(["Notes", "Plan", "Packing"]);
  });
});
