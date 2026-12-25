import { act, renderHook } from "@testing-library/react";
import { expect, it } from "vitest";

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { metaFor } from "../workspace/preview/note-meta";
import { useWorkspace } from "../workspace/store";
import { applyView } from "./model";
import { useViewNow } from "./use-view-now";

const note = (path: string, title: string, needs?: string): NoteMeta => ({ ...metaFor(path, "", 0), path, id: path, title, props: needs ? { needs } : {} });
const schema: TagSchema = { name: "work", color: null, path: "tags/work.yaml", views: [], properties: [{ key: "needs", type: "relation", options: [] }] };
const byTitle: TagView = { name: "V", type: "table" };
const byRelation: TagView = { ...byTitle, sort: [{ key: "needs", dir: "asc" }] };

it("sorts by a relation again when the page it names gets another title, and leaves other views alone", () => {
  const rows = [note("a", "A", "x"), note("b", "B", "y")];
  useWorkspace.setState({ notes: [...rows, note("x", "Ant"), note("y", "Bee")] });
  const plain = renderHook(() => useViewNow(byTitle, schema));
  const related = renderHook(() => useViewNow(byRelation, schema));
  const order = () => applyView(rows, byRelation, schema, related.result.current.at, related.result.current.titles).map((n) => n.path);
  expect(order()).toEqual(["a", "b"]);
  const before = plain.result.current;
  act(() => useWorkspace.setState({ notes: [...rows, note("x", "Cat"), note("y", "Bee")] }));
  expect(order()).toEqual(["b", "a"]);
  expect(plain.result.current.at).toBe(before.at);
  expect(plain.result.current.titles).toBe(before.titles);
});
