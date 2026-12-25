import { describe, expect, it } from "vitest";

import type { TagSchema, TagView } from "../../../lib/vault/types";
import { cardPreview, cardSize, shownKeys, withCard, withShown, withShownOrder } from "./shown";

const prop = (key: string, type = "text") => ({ key, type, options: [] });
const SCHEMA: TagSchema = { name: "task", color: null, path: "tags/task.yaml", views: [], properties: [prop("status", "select"), prop("due", "date"), prop("points", "number"), prop("note"), prop("left", "formula")] };
const view = (type: TagView["type"], more: Partial<TagView> = {}): TagView => ({ name: "V", type, ...more });

describe("the properties a view shows", () => {
  it("are what they were for a view that never said", () => {
    expect(shownKeys(view("table"), SCHEMA)).toEqual(["status", "due", "points", "note", "left"]);
    expect(shownKeys(view("list"), SCHEMA)).toEqual(["status", "due", "points", "left"]);
    expect(shownKeys(view("kanban", { group_by: "status" }), SCHEMA)).toEqual(["due", "points", "note", "left"]);
  });

  it("are shown, hidden and put in order, and keep a key nobody describes any more", () => {
    const saved = view("list", { columns: ["due", "gone"], other: 1 });
    expect(withShown(saved, SCHEMA, "points", true)).toEqual({ ...saved, columns: ["due", "gone", "points"] });
    expect(withShown(saved, SCHEMA, "due", false).columns).toEqual(["gone"]);
    expect(withShown(saved, SCHEMA, "due", true)).toBe(saved);
    expect(withShownOrder(saved, SCHEMA, "gone", "due").columns).toEqual(["gone", "due"]);
    expect(withShownOrder(saved, SCHEMA, "due", null).columns).toEqual(["gone", "due"]);
    expect(withShownOrder(saved, SCHEMA, "due", "gone")).toBe(saved);
  });
});

it("a card's settings are left out of the file at their defaults", () => {
  const large = withCard(view("gallery"), { size: "large", preview: "text" });
  expect([cardSize(large), cardPreview(large)]).toEqual(["large", "text"]);
  expect(withCard(large, { size: "medium", preview: "cover" })).toEqual(view("gallery"));
});
