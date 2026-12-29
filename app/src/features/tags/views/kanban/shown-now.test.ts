// While a card's new value is on its way, the board filters and sorts no more
// than the move asks for, and shows what filtering and sorting everything does.

import { expect, it } from "vitest";

import type { NoteMeta, TagSchema, TagView } from "../../../../lib/vault/types";
import { metaFor } from "../../../workspace/preview/note-meta";
import { applyView } from "../../model";
import { shownNow } from "./Board";
import { withPending, type Pending } from "./model";

const STATUS = ["Todo", "Doing", "Done"];
const schema: TagSchema = { name: "task", color: null, path: "tags/task.yaml", views: [], properties: [{ key: "status", type: "select", options: STATUS }, { key: "points", type: "number", options: [] }] };
const notes: NoteMeta[] = Array.from({ length: 200 }, (_, i) => ({ ...metaFor(`n${i}.md`, "", 0), id: `N${i}`, title: `Page ${(i * 77) % 200}`, tags: ["task"], props: { status: STATUS[i % 3], points: (i * 31) % 17 } }));
const pending = (paths: string[], value: string | null): Pending => new Map(paths.map((path) => [path, { key: "status", value }]));

const VIEWS: [string, Partial<TagView>][] = [
  ["by title", {}],
  ["in an order by hand", { order: ["N9", "N3", "N150", "N20"] }],
  ["by another property", { sort: [{ key: "points", dir: "desc" }] }],
  ["by the property that moves", { sort: [{ key: "status", dir: "asc" }] }],
  ["with a filter on it", { filter: [{ key: "status", op: "is_not", value: "Doing" }] }],
];
it.each(VIEWS)("shows a move %s as the whole view would", (_, part) => {
  const view: TagView = { name: "B", type: "kanban", ...part };
  const given = applyView(notes, view, schema);
  for (const move of [pending(["n0.md", "n3.md", "n150.md"], "Doing"), pending(["n1.md"], null), pending(["n2.md"], "Todo")]) {
    expect(shownNow(given, move, null, { view, schema, reorder: undefined })).toEqual(applyView(withPending(given, move), view, schema));
  }
});
