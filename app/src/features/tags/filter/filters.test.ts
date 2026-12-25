import { describe as group, expect, it } from "vitest";

import type { NoteMeta, PropDef, TagSchema, TagView, ViewFilter } from "../../../lib/vault/types";
import { metaFor } from "../../workspace/preview/note-meta";
import { choicesOf, describe, fieldOf, fieldsOf, filterOf, opsFor, valueFieldOf } from "./conditions";
import { whyNever } from "./why";

const def = (key: string, type: string, options: string[] = []): PropDef => ({ key, type, options });
const schema: TagSchema = {
  name: "film",
  color: null,
  path: "tags/film.yaml",
  views: [],
  properties: [def("status", "select", ["Todo", "Seen"]), def("due", "date"), def("stars", "number"), def("with", "relation"), def("moods", "multi_select", ["Calm", "Loud"]), def("place", "text")],
};
const view: TagView = { name: "All", type: "table" };
const fields = fieldsOf(schema, view);
const field = (key: string) => fieldOf(fields, view, key);
const note = (path: string, props: Record<string, unknown>): NoteMeta => ({ ...metaFor(path, "", 0), id: path.toUpperCase(), title: path.replace(".md", ""), props });
const rows = [note("heat.md", { status: "Seen", due: "2026-10-02", stars: 4, with: ["RAN.MD"], moods: ["Loud", "Calm"], place: "Kino" }), note("ran.md", { status: "Todo" })];

group("the filter form", () => {
  it("offers what makes sense for each kind of property, with the right field for the value", () => {
    expect(opsFor(field("status"))).toEqual(["is", "is_not", "empty", "not_empty"]);
    expect(opsFor(field("due"))).toContain("before");
    expect(opsFor(field("place"))).not.toContain("before");
    expect(opsFor(field("created"))).not.toContain("empty");
    // An older filter keeps its condition, so it can be read and changed.
    expect(opsFor(field("place"), "gt")).toContain("gt");
    expect([field("due"), field("stars"), field("with"), field("status"), field("modified")].map((f) => valueFieldOf(f, "is"))).toEqual(["day", "number", "note", "choice", "day"]);
    expect(choicesOf(field("status"), rows).map((c) => c.value)).toEqual(["Todo", "Seen"]);
  });

  it("saves a number as a number, a day-word as the word, and nothing half given", () => {
    expect(filterOf(field("stars"), "gte", " 3.5 ")).toEqual({ key: "stars", op: "gte", value: 3.5 });
    expect(filterOf(field("stars"), "is", "many")).toBeNull();
    expect(filterOf(field("due"), "is", "This week")).toEqual({ key: "due", op: "is", value: "this-week" });
    expect(filterOf(field("due"), "before", "soon")).toBeNull();
    expect(filterOf(field("due"), "empty", "soon")).toEqual({ key: "due", op: "empty" });
  });

  it("says a filter as a sentence, a related page by its title", () => {
    expect(describe(field("with"), { key: "with", op: "is", value: "RAN.MD" }, rows)).toBe("with is ran");
    expect(describe(field("due"), { key: "due", op: "is", value: "this-week" }, rows)).toBe("due is this week");
  });
});

group("a filter that lets nothing through", () => {
  const why = (filters: ViewFilter[], any = false) => whyNever({ filters, any, fieldOf: field, known: (key) => fields.some((f) => f.key === key), rows, notes: rows });

  it("says why", () => {
    expect(why([{ key: "genre", op: "is", value: "x" }])[0]).toContain("No note here has “genre”");
    expect(why([{ key: "status", op: "is", value: "Watching" }])[0]).toBe("“Watching” is not one of the options of status.");
    expect(why([{ key: "due", op: "before", value: "soon" }])[0]).toBe("“soon” is not a day.");
    expect(why([{ key: "with", op: "is", value: "GONE" }])[0]).toBe("The page it names is gone.");
    expect(why([{ key: "place", op: "gt", value: 3 }])[0]).toContain("counts numbers");
    expect(why([{ key: "status", op: "is", value: "" }])[0]).toContain("has no value yet");
  });

  it("says when two filters rule each other out, unless one is enough", () => {
    const both: ViewFilter[] = [
      { key: "status", op: "is", value: "Todo" },
      { key: "status", op: "is", value: "Seen" },
    ];
    expect(why(both)[0]).toContain("No note can match both filters on status");
    expect(why(both, true)).toEqual([null, null]);
    expect(why([{ key: "due", op: "after", value: "2026-10-05" }, { key: "due", op: "before", value: "2026-10-01" }])[1]).toContain("both filters on due");
    expect(why([{ key: "stars", op: "gt", value: 4 }, { key: "stars", op: "lte", value: 4 }])[0]).toContain("both filters on stars");
    // Several moods can be true of one note, and a span can hold both ends.
    expect(why([{ key: "moods", op: "is", value: "Calm" }, { key: "moods", op: "is", value: "Loud" }])).toEqual([null, null]);
    expect(why([{ key: "stars", op: "gte", value: 4 }, { key: "stars", op: "lte", value: 4 }])).toEqual([null, null]);
  });

  it("stays quiet about a filter that works, or that only finds nothing today", () => {
    expect(why([{ key: "status", op: "is", value: "Seen" }])).toEqual([null]);
    expect(why([{ key: "due", op: "is", value: "today" }])).toEqual([null]);
    expect(why([{ key: "genre", op: "is_not", value: "x" }])).toEqual([null]);
  });
});
