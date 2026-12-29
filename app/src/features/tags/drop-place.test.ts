// Where pages dragged in from elsewhere land in a view, and what they are given.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TagSchema, TagView } from "../../lib/vault/types";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { landInTag } from "./drop-land";
import { spotAt, type DropSpot } from "./drop-place";
import { fakeBatch } from "./views/table/select-testing";

const schema: TagSchema = { name: "task", color: null, path: "tags/task.yaml", views: [], properties: [{ key: "status", type: "select", options: ["Todo", "Done"] }, { key: "due", type: "date", options: [] }] };
const SEED = {
  "tags/task.yaml": "name: task\nviews:\n  - {name: Rows, type: list}\n",
  "library/a.md": "---\nid: 01A\ntitle: Alpha\ntags: [task]\nprops:\n  status: Done\n---\n",
  "library/b.md": "---\nid: 01B\ntitle: Beta\ntags: [task]\nprops:\n  status: Todo\n---\n",
  "library/c.md": "---\nid: 01C\ntitle: Gamma\n---\n",
};
const board: TagView = { name: "Rows", type: "kanban" };
const list: TagView = { name: "Rows", type: "list" };
const at = (html: string, view: TagView, y = 0, ordered = true) => {
  document.body.innerHTML = html;
  const target = document.querySelector("[data-under]")!;
  target.getBoundingClientRect = () => ({ left: 0, width: 100, top: 0, height: 20 }) as DOMRect;
  return spotAt(target, 0, y, { view, schema, ordered, noteAt: (path) => noteAt(useWorkspace.getState().notes, path) });
};
const said = (spot: DropSpot | null) => spot && [spot.how, spot.over, spot.group && [spot.group.id, spot.group.label]];

let vault: MemoryVault;
const toast = vi.fn();
beforeEach(async () => {
  vault = new MemoryVault({ ...SEED });
  useWorkspace.setState({ client: vault, notes: await vault.list(), toast });
  toast.mockClear();
});

describe("the place under the pointer", () => {
  it("is a card of a board, or its column", () => {
    const column = (inner: string, more = "") => `<div data-column="done" ${more}>${inner}</div>`;
    expect(said(at(column('<p data-row="library/a.md" data-under></p>'), board, 15))).toEqual(["after", "library/a.md", ["Done", "Done"]]);
    expect(said(at(column('<p data-row="library/a.md" data-under></p>'), board, 15, false))).toEqual(["into", null, ["Done", "Done"]]);
    expect(said(at(column("<p data-under></p>"), board))).toEqual(["into", null, ["Done", "Done"]]);
    expect(at(column("<p data-under></p>", 'data-refuses=""'), board)).toBeNull();
  });

  it("is a row of a list, or its group", () => {
    const group = '<div class="ui-group"><p data-row="group:Todo"></p><p data-row="library/b.md" data-under></p></div>';
    expect(said(at('<p data-row="library/b.md" data-under></p>', list, 2))).toEqual(["before", "library/b.md", null]);
    expect(said(at(group, { ...list, group_by: "status" }, 2))).toEqual(["into", null, ["Todo", "Todo"]]);
    // Nobody can be given the day it was made.
    expect(at(group, { ...list, group_by: "created" }, 2)).toBeNull();
    expect(at('<p data-row="library/b.md" data-under></p>', { ...list, type: "timeline" })).toBeNull();
  });
});

describe("pages dropped there", () => {
  const dest = (view: TagView, reveal = vi.fn()) => ({ tag: "task", view, schema, folder: null, reveal });

  it("gain the tag, the column's value and their place, as one change", async () => {
    const { runBatch } = fakeBatch(vault);
    const spot = at('<div data-column="done"><p data-row="library/a.md" data-under></p></div>', board, 0)!;
    await landInTag(["library/c.md"], spot, dest(board));
    expect(runBatch).toHaveBeenCalledTimes(1);
    expect(runBatch.mock.calls[0]![0]).toEqual([
      { kind: "tags", path: "library/c.md", add: ["task"], remove: [] },
      { kind: "update_props", path: "library/c.md", props: { status: "Done" } },
      { kind: "set_view_order", tag: "task", view: "Rows", ids: ["01C", "01A", "01B"] },
    ]);
    expect(toast.mock.lastCall).toMatchObject(["Put “Gamma” in Done", { label: "Undo" }]);
  });

  it("gain the tag and the value where the vault makes no commits", async () => {
    const spot = at('<div data-column="done" data-under></div>', board)!;
    await landInTag(["library/c.md"], spot, dest(board));
    const { tags, props } = (await vault.read("library/c.md")).meta;
    expect([tags, props]).toEqual([["task"], { status: "Done" }]);
  });
});
