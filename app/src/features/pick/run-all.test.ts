// One change to many pages: a commit for each hundred, one notice, one Undo.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { BatchChange, BatchRun } from "../../lib/vault/batch-types";
import type { NoteFile } from "../../lib/vault/types";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { insideChanges, moveChanges, tagChanges } from "../tags/views/table/bulk-changes";
import { batchesOf, runAll, tellAll } from "./run-all";

const name = (i: number) => `P${String(i).padStart(3, "0")}`;
const path = (i: number) => `library/${name(i)}.md`;
const many = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [path(i), `---\nid: id-${i}\ntitle: ${name(i)}\n---\nText ${i}\n`]));

let vault: MemoryVault;

/** The preview vault with the core's batches: all or none, one commit each, which goes back whole or not at all. */
function withCommits(refuse: (batch: number) => string | null = () => null) {
  const commits = new Map<string, { back: () => Promise<unknown>; left: NoteFile[] }>();
  const undone: string[] = [];
  const runBatch = vi.fn(async (changes: BatchChange[]): Promise<BatchRun> => {
    if (changes.length > 100) throw new Error("A batch has at most 100 changes");
    const no = refuse(runBatch.mock.calls.length);
    if (no) throw new Error(no);
    const left: NoteFile[] = [];
    for (const c of changes) left.push(await (c.kind === "move" ? vault.move(c.path as string, c.project as string | null) : vault.setTags(c.path as string, c.add as string[], c.remove as string[])));
    const commit = `c${commits.size + 1}`;
    commits.set(commit, {
      left,
      back: () => Promise.all(changes.map((c, i) => (c.kind === "move" ? vault.move(left[i]!.meta.path, null) : vault.setTags(c.path as string, c.remove as string[], c.add as string[])))),
    });
    return { changes: changes.length, results: left.map(({ meta }) => ({ path: meta.path, id: meta.id, title: meta.title })), commit };
  });
  vault.runBatch = runBatch;
  vault.undoCommit = async (commit) => {
    const { back, left } = commits.get(commit)!;
    for (const file of left) {
      if ((await vault.read(file.meta.path)).hash !== file.hash) return { reverted: [], conflict: { path: file.meta.path, detail: "Edited since" } } as never;
    }
    await back();
    undone.push(commit);
    return { reverted: [], conflict: null } as never;
  };
  return { runBatch, undone };
}

const open = async (files: Record<string, string>) => {
  localStorage.clear();
  vault = new MemoryVault(files);
  useWorkspace.setState({ ...derive(initialLayout()), recent: [], toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
};
const notes = () => useWorkspace.getState().notes;
const tagged = async () => (await vault.list()).filter((n) => n.tags.includes("trip")).length;
const last = () => useWorkspace.getState().toasts.at(-1)!;
const tag = async (progress?: (done: number, total: number) => void) => {
  const planned = tagChanges(notes(), "trip");
  const ran = await runAll(planned.changes, { reason: "Add #trip", progress });
  return tellAll(ran, { noun: "page", did: (what) => `Tagged ${what} #trip`, undone: "Took back the tag #trip" });
};

describe("a change to more pages than one commit holds", () => {
  beforeEach(() => open(many(250)));

  it("goes in commits of a hundred, with progress, one notice and one Undo for all", async () => {
    const { runBatch, undone } = withCommits();
    const progress = vi.fn();
    expect(await tag(progress)).toBe(true);
    expect(runBatch.mock.calls.map(([changes]) => changes.length)).toEqual([100, 100, 50]);
    expect(progress.mock.calls).toEqual([
      [100, 250],
      [200, 250],
      [250, 250],
    ]);
    expect(useWorkspace.getState().toasts.map((t) => t.text)).toEqual(["Tagged 250 pages #trip"]);
    expect(await tagged()).toBe(250);
    await undoLast();
    expect(undone).toEqual(["c3", "c2", "c1"]);
    expect(await tagged()).toBe(0);
    expect(last().text).toBe("Took back the tag #trip");
    expect((await vault.read(path(7))).text).toBe(many(8)[path(7)]);
  });

  it("keeps what was made when a later part is refused, says so, and Undo takes that back", async () => {
    const { undone } = withCommits((batch) => (batch === 2 ? 'Change 3 of 100 (tags): "P102" is held open. Nothing in the batch was changed.' : null));
    expect(await tag()).toBe(false);
    expect(await tagged()).toBe(100);
    expect(last().text).toBe('Tagged 100 of 250 pages #trip. The other 150 were not changed: "P102" is held open.');
    expect(last().failed).toBe(true);
    await undoLast();
    expect(undone).toEqual(["c1"]);
    expect(await tagged()).toBe(0);
  });

  it("changes nothing and offers no Undo when the first part is refused", async () => {
    withCommits(() => 'Change 1 of 100 (tags): "P000" is held open. Nothing in the batch was changed.');
    expect(await tag()).toBe(false);
    expect(last().text).toBe('Nothing was changed: "P000" is held open.');
    expect(last().step).toBeUndefined();
    expect(await tagged()).toBe(0);
  });

  it("takes back the parts that can go when a page changed since, and names it", async () => {
    const { undone } = withCommits();
    await tag();
    const edited = await vault.read(path(120));
    await vault.saveBody(path(120), "Text 120\nMore words\n", edited.hash);
    await undoLast();
    // The hundred that were changed together with it stay as they are, its new words above all.
    expect(undone).toEqual(["c3", "c1"]);
    expect(await tagged()).toBe(100);
    expect((await vault.read(path(120))).text).toContain("More words");
    expect(last().text).toBe("Took back 150 of 250 changes. “P120” was changed since, so the 100 pages changed together with it stay as they are");
  });

  it("tries again only what could not be taken back for another reason", async () => {
    const { undone } = withCommits();
    await tag();
    const real = vault.undoCommit;
    vault.undoCommit = async (commit) => (commit === "c2" ? Promise.reject(new Error("Another program holds the file")) : real(commit));
    await undoLast();
    expect(undone).toEqual(["c3", "c1"]);
    expect(last()).toMatchObject({ failed: true, action: { label: "Try again" } });
    vault.undoCommit = real;
    await last().action!.run();
    expect(undone).toEqual(["c3", "c1", "c2"]);
    expect(await tagged()).toBe(0);
  });
});

describe("where a change cannot be one commit", () => {
  const FILES = {
    ...many(3),
    "library/child.md": "---\nid: id-child\ntitle: Child\nparent: id-0\n---\nC\n",
    "projects/demo/_project.md": "---\nid: id-demo\ntitle: Demo\ntype: project\n---\n",
  };
  beforeEach(() => open(FILES));
  const paths = async () => (await vault.list()).map((n) => n.path).sort();

  it("goes page by page, and Undo takes each back but one that changed since", async () => {
    expect(await tag()).toBe(true);
    expect(await tagged()).toBe(5);
    await vault.setTags(path(1), [], ["trip"]);
    await useWorkspace.getState().refresh();
    await undoLast();
    expect(await tagged()).toBe(0);
    expect(last().text).toBe("Took back 4 of 5 changes. “P001” was changed since");
  });

  it("puts pages on a whiteboard, and Undo takes off only the ones it added", async () => {
    const board = await vault.createBoard("Plan", null);
    await vault.addToBoard(board, [path(0)]);
    const ran = await runAll([{ kind: "add_to_board", board, notes: [path(0), path(1)] }], { reason: "Add" });
    tellAll(ran, { noun: "page", did: (these) => `Added ${these}`, undone: "Took off" });
    const files = async () => (await vault.board(board)).nodes.map((n) => n.file);
    expect(await files()).toEqual([path(0), path(1)]);
    await undoLast();
    expect(await files()).toEqual([path(0)]);
  });

  it("moves a page with its sub-page once, leaves projects, and puts them back", async () => {
    const before = await paths();
    const planned = moveChanges(notes(), notes(), "demo");
    expect(planned.changes.map((c) => c.path)).not.toContain("library/child.md");
    expect(planned.changes.map((c) => c.path)).not.toContain("projects/demo/_project.md");
    const ran = await runAll(planned.changes, { reason: "Move" });
    await tellAll(ran, { noun: "page", did: (what) => `Moved ${what} to Demo`, undone: "Moved them back" });
    expect(await paths()).toContain("projects/demo/pages/child.md");
    await undoLast();
    expect(await paths()).toEqual(before);
  });

  it("puts pages inside another, a sub-page staying in its own page", () => {
    const planned = insideChanges(notes(), [path(0), "library/child.md", path(1)], notes().find((n) => n.path === path(2))!);
    expect(planned).toEqual({
      changes: [
        { kind: "set_parent", path: path(0), parent: path(2) },
        { kind: "set_parent", path: path(1), parent: path(2) },
      ],
      skipped: 0,
    });
  });

  it("follows moved pages and their sub-pages in the tabs, there and back", async () => {
    withCommits();
    useWorkspace.getState().openPath("library/child.md");
    const ran = await runAll([{ kind: "move", path: path(0), project: "demo" }], { reason: "Move" });
    await tellAll(ran, { noun: "page", did: (what) => `Moved ${what} to Demo`, undone: "Moved it back" });
    expect(last().text).toBe("Moved “P000” to Demo");
    expect(useWorkspace.getState().place.path).toBe("projects/demo/pages/child.md");
    await undoLast();
    expect(useWorkspace.getState().place.path).toBe("library/child.md");
  });
});

it("cuts a batch before it holds more text than the core takes", () => {
  const big = "x".repeat(400 * 1024);
  const changes = Array.from({ length: 5 }, (_, i) => ({ kind: "update_props", path: path(i), props: { text: big } }));
  expect(batchesOf(changes).map((b) => b.length)).toEqual([2, 2, 1]);
});
