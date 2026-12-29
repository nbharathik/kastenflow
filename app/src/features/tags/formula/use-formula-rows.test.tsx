import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { FormulaFill, NoteMeta, TagSchema, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { notesWith } from "../model";
import { useSteady } from "../steady";
import { useFormulaRows } from "./use-formula-rows";

const note = (path: string, tag: string, points: number): NoteMeta => ({ path, id: path, title: path, kind: "page", icon: null, cover: null, parent: null, project: null, tags: [tag], modified: 0, created: null, updated: null, excerpt: "", words: 0, props: { points }, locked: false });
const schema: TagSchema = { name: "work", color: null, path: "tags/work.yaml", views: [], properties: [{ key: "double", type: "formula", options: [], formula: "points * 2" }] };

/** The core's part: twice the points of each note of the tag, as new objects each time it is asked. */
const tagFormulas = vi.fn(async (): Promise<FormulaFill> => ({
  values: Object.fromEntries(useWorkspace.getState().notes.filter((n) => n.tags.includes("work")).map((n) => [n.path, { double: Number(n.props.points) * 2 }])),
  problems: { odd: { double: "It has no points." } },
}));

const open = () =>
  renderHook(() => {
    const notes = useWorkspace((s) => s.notes);
    return useFormulaRows("work", schema, useSteady(notesWith(notes, "work")));
  });
const doubles = (rows: readonly NoteMeta[]) => rows.map((n) => n.props.double);
const change = (path: string, next: NoteMeta) => act(async () => useWorkspace.setState((s) => ({ notes: s.notes.map((n) => (n.path === path ? next : n)) })));

beforeEach(() => {
  tagFormulas.mockClear();
  useWorkspace.setState({ client: { tagFormulas } as unknown as VaultClient, notes: [...Array.from({ length: 50 }, (_, i) => note(`w${i}`, "work", i)), note("other", "home", 1)] });
});
afterEach(cleanup);

it("keeps every row, and the list, when another page of the vault changes", async () => {
  const { result } = open();
  await waitFor(() => expect(doubles(result.current.notes)[3]).toBe(6));
  const before = result.current;
  await change("other", note("other", "home", 2));
  // The core is asked, since a formula may read any page.
  expect(tagFormulas).toHaveBeenCalledTimes(2);
  expect(result.current).toBe(before);
});

it("makes one new row when one cell is written", async () => {
  const { result } = open();
  await waitFor(() => expect(doubles(result.current.notes)[3]).toBe(6));
  const before = result.current.notes;
  await change("w3", note("w3", "work", 30));
  await waitFor(() => expect(doubles(result.current.notes)[3]).toBe(60));
  expect(result.current.notes.filter((row, i) => row !== before[i]).map((n) => n.path)).toEqual(["w3"]);
});

it("shows the last answer at once when the database is opened again", async () => {
  const first = open();
  await waitFor(() => expect(doubles(first.result.current.notes)[3]).toBe(6));
  first.unmount();
  const again = open();
  expect(doubles(again.result.current.notes)[3]).toBe(6);
  await waitFor(() => expect(tagFormulas).toHaveBeenCalledTimes(2));
});
