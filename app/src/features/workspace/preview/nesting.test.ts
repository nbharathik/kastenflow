// Pages inside pages in the preview vault, as kasten-core's nest_note has them.

import { describe, expect, it } from "vitest";

import type { NewNote } from "../../../lib/vault/types";
import { MemoryVault } from "./memory-vault";

const SEED = { "projects/trip/_project.md": "---\nid: T\ntitle: Trip\ntype: project\n---\n" };
const page = (title: string, extra: Partial<NewNote> = {}): NewNote => ({ kind: "page", title, date: "2026-09-24", ...extra });

describe("pages inside pages, in the preview", () => {
  it("puts a page inside another, moving it there with its sub-pages, and takes it out again", async () => {
    const v = new MemoryVault(SEED);
    const outer = await v.create(page("Route", { project: "trip" }));
    const ideas = await v.create(page("Ideas"));
    await v.create(page("Idea one", { parent: ideas.meta.path }));
    const nested = await v.nest(ideas.meta.path, outer.meta.path);
    expect(nested.meta.path).toBe("projects/trip/pages/ideas.md");
    expect(nested.meta.parent).toBe(outer.meta.id);
    const one = (await v.list()).find((n) => n.title === "Idea one")!;
    expect(one.path).toBe("projects/trip/pages/idea-one.md");
    expect(one.parent).toBe(ideas.meta.id);

    const out = await v.nest(nested.meta.path, null);
    expect(out.meta.parent ?? null).toBeNull();
    expect(out.meta.path).toBe(nested.meta.path);
  });

  it("refuses a page inside itself, its own sub-page, or anything but a page", async () => {
    const v = new MemoryVault(SEED);
    const outer = await v.create(page("Outer"));
    const inner = await v.create(page("Inner", { parent: outer.meta.path }));
    await expect(v.nest(outer.meta.path, outer.meta.path)).rejects.toThrow(/itself/);
    await expect(v.nest(outer.meta.path, inner.meta.path)).rejects.toThrow(/itself/);
    const card = await v.create({ kind: "card", title: "Card", date: "2026-09-24" });
    await expect(v.nest(inner.meta.path, card.meta.path)).rejects.toThrow(/Only a page/);
  });

  it("takes a project for a page with pages in it: it holds others, and goes inside another by its header alone", async () => {
    const v = new MemoryVault(SEED);
    const outer = await v.create(page("Outer"));
    const inner = await v.create(page("Inner"));
    const nested = await v.nest(inner.meta.path, "projects/trip/_project.md");
    expect(nested.meta).toMatchObject({ path: "projects/trip/pages/inner.md", parent: "T", project: "trip" });
    expect((await v.create(page("New", { parent: "projects/trip/_project.md" }))).meta).toMatchObject({ path: "projects/trip/pages/new.md", parent: "T" });
    expect((await v.nest("projects/trip/_project.md", outer.meta.path)).meta).toMatchObject({ path: "projects/trip/_project.md", parent: outer.meta.id });
    // What is in the project is inside it, also without saying so.
    const own = await v.create(page("Own", { project: "trip" }));
    await expect(v.nest("projects/trip/_project.md", own.meta.path)).rejects.toThrow(/itself/);
    // Nor is the page that it is in filed in its folder.
    await expect(v.move(outer.meta.path, "trip")).rejects.toThrow(/itself/);
    const order = [own.meta.id!, inner.meta.id!];
    expect((await v.reorderChildren("projects/trip/_project.md", order)).meta.childrenOrder?.slice(0, 2)).toEqual(order);
  });
});

describe("a page that gets pages inside it, in the preview", () => {
  const TEXT = "---\nid: A\ntype: page # a page\nx-own: {a: 1}\nprops:\n  start: 2026-05-01\n---\nTo [the route](route.md), [[Food]].\n";
  const VAULT = {
    "library/late-trip.md": TEXT,
    "library/route.md": "---\nid: B\ntitle: Route\nparent: A\n---\nOf [[Late trip]].\n",
    "library/food.md": "---\nid: C\ntitle: Food\nparent: B\n---\nEat.\n",
    "library/index.md": "---\ntitle: Index\n---\n[Trip](late-trip.md) and [[late-trip]]\n",
  };

  it("is a project with them, and keeps every line of its own", async () => {
    const v = new MemoryVault(VAULT);
    const made = await v.pageToProject("library/late-trip.md");
    expect(made.meta).toMatchObject({ path: "projects/late-trip/_project.md", id: "A", kind: "project", project: "late-trip" });
    expect(made.moves).toEqual([
      ["library/late-trip.md", "projects/late-trip/_project.md"],
      ["library/route.md", "projects/late-trip/pages/route.md"],
      ["library/food.md", "projects/late-trip/pages/food.md"],
    ]);
    // It looks as it did: no home of a project comes above the text by itself.
    expect(made.meta.props).toEqual({ start: "2026-05-01", home: false });
    expect(made.text).toContain("x-own: {a: 1}\n");
    expect(made.text).toContain("To [the route](pages/route.md), [[Food]].\n");
    expect((await v.read("library/index.md")).text).toContain("[Trip](../projects/late-trip/_project.md)");
    expect((await v.read("projects/late-trip/pages/food.md")).meta.parent).toBe("B");
  });

  it("stays a page where it would lose something by it, with nothing written", async () => {
    const stays = { "library/home.md": "---\nprops:\n  home: true\n---\n", "library/old.md": "---\nprops:\n  archived: true\n---\n", "library/code.md": "---\nlayout: smart\n---\n", "Trips/rome.md": "Rome.\n" };
    const v = new MemoryVault({ ...VAULT, ...stays });
    const before = (await v.list()).map((n) => n.path);
    for (const path of [...Object.keys(stays), "library/route.md"]) await expect(v.pageToProject(path)).rejects.toThrow(/stays a page/);
    expect((await v.list()).map((n) => n.path)).toEqual(before);
  });
});
