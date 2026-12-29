// The table of cases the core is held to as well (`tag_query_tests.rs`), so a
// view shows a person and an agent the same rows in the same order.

import { describe, expect, it } from "vitest";

import table from "../../../../fixtures/tables/view-cases.json";
import type { NoteMeta, TagView } from "../../lib/vault/types";
import { metaFor } from "../workspace/preview/note-meta";
import { parseSchema } from "../workspace/preview/memory-extras";
import { applyView } from "./model";
import { titlesOf } from "./titles";

const schema = parseSchema("tags/task.yaml", table.schema);
const notes = table.notes.map((n) => ({ ...metaFor(n.path, "", 0), created: null, project: null, kind: "note", ...n }) as unknown as NoteMeta);

describe("a view's rows", () => {
  it.each(table.cases)("$name", ({ view, rows }) => {
    const shown = applyView(notes, { name: "V", type: "table", ...view } as TagView, schema, { today: "2026-10-01", weekStart: 1 }, titlesOf(notes));
    expect(shown.map((n) => n.path.replace(/\.md$/, ""))).toEqual(rows);
  });
});
