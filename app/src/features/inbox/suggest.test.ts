import { describe, expect, it } from "vitest";

import type { NoteMeta, RelatedNote } from "../../lib/vault/types";
import { isArchived } from "../workspace/project-order";
import { suggestHome } from "./suggest";

function note(path: string, extra: Partial<NoteMeta> = {}): NoteMeta {
  return {
    path,
    id: path,
    title: path.split("/").pop()!.replace(".md", ""),
    kind: "card",
    project: null,
    parent: null,
    icon: null,
    cover: null,
    tags: [],
    created: null,
    updated: null,
    modified: 0,
    size: 0,
    excerpt: "",
    words: 0,
    props: {},
    ...extra,
  } as NoteMeta;
}

const similar = (...paths: string[]): RelatedNote[] => paths.map((path) => ({ path, title: path, icon: null, shared: [], linked: false }));

describe("where an inbox note may belong", () => {
  const notes = [
    note("projects/pottery/_project.md", { kind: "project", project: "pottery", title: "Pottery" }),
    note("projects/pottery/cards/kiln.md", { project: "pottery", tags: ["studio", "firing"] }),
    note("projects/pottery/cards/glaze.md", { project: "pottery", tags: ["studio"] }),
    note("projects/garden/cards/beds.md", { project: "garden", tags: ["spring"] }),
    note("library/wheel.md", { tags: ["studio", "firing"] }),
    note("inbox/new.md", { tags: ["firing"] }),
  ];
  const card = notes[5]!;

  it("suggests the project most of its similar notes are in, and their tags", () => {
    const home = suggestHome(card, similar("projects/pottery/cards/kiln.md", "library/wheel.md", "projects/pottery/cards/glaze.md", "projects/garden/cards/beds.md"), notes);
    expect(home.places).toEqual([expect.objectContaining({ title: "Pottery", go: { kind: "move", project: "pottery" } })]);
    // Tags two of them share, not the ones it has already.
    expect(home.tags).toEqual(["studio"]);
  });

  it("suggests nothing from a single note, or notes of the inbox", () => {
    expect(suggestHome(card, similar("projects/garden/cards/beds.md", "library/wheel.md"), notes)).toEqual({ places: [], tags: [] });
    expect(suggestHome(card, [], notes)).toEqual({ places: [], tags: [] });
  });

  it("does not suggest the project it is in already", () => {
    const inPottery = { ...card, project: "pottery" };
    expect(suggestHome(inPottery, similar("projects/pottery/cards/kiln.md", "projects/pottery/cards/glaze.md"), notes).places).toEqual([]);
  });
});

describe("places from the item's own words", () => {
  const notes = [
    note("projects/pottery/_project.md", { kind: "project", project: "pottery", title: "Pottery course" }),
    note("projects/kitchen/_project.md", { kind: "project", project: "kitchen", title: "Kitchen", props: { archived: true } }),
    note("projects/kitchen/pages/oven.md", { kind: "page", project: "kitchen", title: "Oven" }),
    note("projects/pottery/pages/glaze.md", { kind: "page", project: "pottery", title: "Glaze recipes" }),
    note("library/reading.md", { kind: "page", title: "Reading list" }),
    note("inbox/new.md", { title: "New glaze recipes from the pottery course" }),
  ];
  const card = notes.at(-1)!;
  const titles = (text: string, item = card) => suggestHome(item, [], notes, { text, boards: [{ path: "library/oven.canvas", title: "Kiln plans", project: null, nodes: 2, modified: 0 }] }).places.map((p) => p.title);

  it("ranks a link first, then names in the title, then names in the text, at most three", () => {
    expect(titles("")).toEqual(["Pottery course", "Glaze recipes"]);
    expect(titles("See [[Reading list]] and the kiln plans.")).toEqual(["Reading list", "Pottery course", "Glaze recipes"]);
    expect(titles("Draw the kiln plans again.", note("inbox/x.md", { title: "Tomorrow" }))).toEqual(["Kiln plans"]);
  });

  it("never offers an archived project or a page in one", () => {
    expect(isArchived(notes[1]!)).toBe(true);
    expect(titles("The oven in the kitchen", note("inbox/x.md", { title: "Kitchen oven" }))).toEqual([]);
  });

  it("answers from its index: many notes cost one item next to nothing", () => {
    const many = [...notes, ...Array.from({ length: 5000 }, (_, i) => note(`library/n${i}.md`, { kind: "page", title: `Thing ${i}` }))];
    suggestHome(card, [], many);
    const start = performance.now();
    for (let i = 0; i < 100; i++) suggestHome(card, [], many);
    expect((performance.now() - start) / 100).toBeLessThan(5);
  });
});
