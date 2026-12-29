import { describe, expect, it } from "vitest";

import type { NoteMeta, TagSchema } from "../../lib/vault/types";
import { statusChanges } from "./add-status";
import { makeForm, readForm, reorder } from "./form";
import { changeOf, orderOf, pagesOf, shownIn, viewFor } from "./pages";
import { ownAfter, propertiesOf, readProperties, schemaFor, statusFor } from "./schema";

const note = (path: string, title: string, props: Record<string, unknown> = {}, tags: string[] = []): NoteMeta => ({ path, title, id: path, kind: "page", project: null, tags, props, created: null, updated: null, modified: 0 }) as unknown as NoteMeta;
const FROM = { path: "library/home.md", project: null };
const items = (...links: string[]) => readForm(makeForm("list", links))!.items;
const NOTES = [note("library/b.md", "Beta"), note("library/a.md", "Alpha"), note("library/x/same.md", "Same"), note("library/y/same.md", "Same")];

describe("the pages of a view", () => {
  it("are those the links go to, in the links' order, each once", () => {
    const shown = pagesOf(items("Beta", "library/a|Any name", "library/b.md"), NOTES, FROM);
    expect(shown.notes.map((n) => n.title)).toEqual(["Beta", "Alpha"]);
    expect(shown.places.get("library/b.md")).toEqual([0, 2]);
  });

  it("leaves out and counts links that lead nowhere, or to several pages", () => {
    const list = items("Gone", "Same", "Alpha");
    expect(pagesOf(list, NOTES, FROM)).toMatchObject({ missing: 1, unclear: 1, notes: [{ title: "Alpha" }] });
    expect(pagesOf(list, [...NOTES, note("library/gone.md", "Gone")], FROM).notes.map((n) => n.title)).toEqual(["Gone", "Alpha"]);
  });

  it("are put in an order that leaves links to pages not here where they are", () => {
    const text = makeForm("list", ["Alpha", "Gone", "Beta", "library/x/same"]);
    const { places } = pagesOf(readForm(text)!.items, NOTES, FROM);
    const next = reorder(text, orderOf(["library/x/same.md", "library/a.md", "library/b.md"], places, 4));
    expect(readForm(next)!.items.map((i) => i.inner)).toEqual(["library/x/same", "Gone", "Alpha", "Beta"]);
  });

  it("stand in the links' order until the view sorts them", () => {
    const pages = [NOTES[0]!, NOTES[1]!];
    const view = { name: "List", type: "list" as const };
    expect(shownIn(pages, view, null).map((n) => n.title)).toEqual(["Beta", "Alpha"]);
    expect(shownIn(pages, { ...view, sort: [{ key: "title", dir: "asc" }] }, null).map((n) => n.title)).toEqual(["Alpha", "Beta"]);
  });
});

describe("the view's settings", () => {
  it("writes only what changed, never what was only assumed", () => {
    const form = readForm('<!-- view list {"later":1,"filter":"odd"} -->\n<!-- /view -->')!;
    const view = viewFor(form, null);
    expect(view).toMatchObject({ name: "List", type: "list", columns: [], later: 1 });
    expect(changeOf(view, { ...view, density: "compact" })).toEqual({ settings: { density: "compact" }, kind: null });
    expect(changeOf(view, { ...view, type: "table", columns: ["due"] })).toEqual({ settings: { columns: ["due"] }, kind: "table" });
  });
});

describe("the properties of the pages", () => {
  const schema = (name: string, properties: TagSchema["properties"]): TagSchema => ({ name, color: null, properties, views: [], path: `tags/${name}.yaml` });
  const pages = [
    note("a.md", "A", { status: "Todo", due: "2026-01-02", odd: { a: 1 } }, ["Task"]),
    note("b.md", "B", { price: 3, done: true, link: "https://example.org", kinds: ["x", "y"], text: "2026", empty: null }),
  ];
  const schemas = [schema("task", [{ key: "status", type: "select", options: ["Todo", "Done"] }, { key: "left", type: "formula", options: [], formula: "1" }]), schema("other", [{ key: "unused", type: "text", options: [] }])];
  const found = propertiesOf(pages, schemas);

  it("come from their tags' schemas, then from their values", () => {
    expect(found.map((d) => [d.key, d.type])).toEqual([
      ["status", "select"],
      ["left", "formula"],
      ["due", "date"],
      ["price", "number"],
      ["done", "checkbox"],
      ["link", "url"],
      ["kinds", "multi_select"],
      ["text", "text"],
    ]);
  });

  it("keeps in the view only what it adds", () => {
    const wide = found.map((d) => (d.key === "status" ? { ...d, options: [...d.options, "Later"] } : d));
    const own = ownAfter(found, [], [...wide, { key: "who", type: "text", options: [] }]);
    expect(own.map((d) => d.key)).toEqual(["status", "who"]);
    expect(schemaFor(found, own).properties.find((d) => d.key === "status")!.options).toEqual(["Todo", "Done", "Later"]);
    expect(ownAfter(found, own, schemaFor(found, own).properties)).toEqual(own);
    expect(ownAfter(found, own, found)).toEqual([]);
  });

  it("reads kept definitions with their unknown parts, and leaves out broken ones", () => {
    expect(readProperties([{ key: "a", type: "select", options: ["x", 1], later: true }, { key: "b" }, 3])).toEqual([{ key: "a", type: "select", options: ["x"], later: true }]);
    expect(readProperties("no")).toEqual([]);
  });

  it("gives a Status only to pages without one", () => {
    expect(statusFor([{ key: "Status", type: "text", options: [] }])).toEqual({ key: "Status", type: "select", options: ["Todo", "Doing", "Done"] });
    expect(statusChanges(pages, "status")).toEqual([{ kind: "update_props", path: "b.md", props: { status: "Todo" } }]);
  });
});
