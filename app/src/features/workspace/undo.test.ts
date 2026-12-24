// Undo from anywhere: the newest step first, once each, nothing when it no longer fits, and again where that is safe.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "./preview/memory-vault";
import { useWorkspace } from "./store";
import { STEPS, canUndo, redoLast, remember, undoLast, undoStep, useUndo } from "./undo";

const ws = () => useWorkspace.getState();
const texts = () => ws().toasts.map((t) => t.text);
const kept = { load: () => null, save: () => {} };

beforeEach(async () => {
  await ws().connect({ client: new MemoryVault({ "library/plan.md": "---\nid: p1\ntitle: Plan\n---\nWords.\n", "library/list.md": "---\nid: l1\ntitle: List\n---\n" }, kept) });
  useWorkspace.setState({ toasts: [] });
});

describe("undo from anywhere", () => {
  it("takes back the newest first, each once, and says when there is nothing left", async () => {
    const log: string[] = [];
    ws().toast("One", { label: "Undo", run: () => log.push("one") });
    ws().toast("Two", { label: "Undo", run: () => log.push("two") });
    const two = ws().toasts.at(-1)!;
    await undoLast();
    // The notice went with its step, and its button would do nothing now.
    expect(texts()).not.toContain("Two");
    await two.action!.run();
    await undoLast();
    expect(log).toEqual(["two", "one"]);
    await undoLast();
    expect(texts().at(-1)).toBe("Nothing to undo");
  });

  it("does nothing and says so when things changed since", async () => {
    const run = vi.fn();
    remember("Moved “A” to B", { run, fits: () => false });
    await undoLast();
    expect(run).not.toHaveBeenCalled();
    expect(ws().toasts.at(-1)).toMatchObject({ failed: true, text: "Not undone, because it changed since: Moved “A” to B" });
    expect(useUndo.getState().undone).toEqual([]);
  });

  it("does it again and back, and forgets that once something else is done", async () => {
    let on = true;
    remember("Turned it on", { run: () => void (on = false), again: () => (on = true) });
    await undoLast();
    expect(on).toBe(false);
    await redoLast();
    expect(on).toBe(true);
    await undoLast();
    expect(on).toBe(false);
    remember("Something else", { run: () => {} });
    await redoLast();
    expect(on).toBe(false);
    expect(texts().at(-1)).toBe("Nothing to do again");
  });

  it("offers no redo after an undo that failed", async () => {
    remember("Broken", { run: () => Promise.reject(new Error("The disk is full")), again: () => {} });
    await undoLast();
    expect(ws().toasts.at(-1)).toMatchObject({ failed: true, text: "The disk is full" });
    expect(useUndo.getState().undone).toEqual([]);
  });

  it("keeps the last twenty, and none of another vault", async () => {
    for (let i = 0; i < STEPS + 5; i++) remember(`Step ${i}`, { run: () => {} });
    expect(useUndo.getState().done).toHaveLength(STEPS);
    expect(useUndo.getState().done[0]!.text).toBe("Step 5");
    const old = useUndo.getState().done.at(-1)!.id;
    await ws().connect({ client: new MemoryVault({}, kept) });
    expect(canUndo(old)).toBe(false);
    await undoStep(old);
    expect(texts().at(-1)).toMatch(/no longer be undone/);
  });
});

describe("undo of what is done to pages", () => {
  const titles = () => ws().notes.map((n) => n.title).sort();

  it("renames back, and again", async () => {
    await ws().rename("library/plan.md", "Budget");
    await undoLast();
    expect(titles()).toEqual(["List", "Plan"]);
    await redoLast();
    expect(titles()).toEqual(["Budget", "List"]);
    await undoLast();
    expect(titles()).toEqual(["List", "Plan"]);
  });

  it("leaves a page alone that was renamed once more by someone else", async () => {
    await ws().rename("library/plan.md", "Budget");
    const now = ws().notes.find((n) => n.title === "Budget")!;
    const other = await ws().client!.rename(now.path, "Costs");
    await ws().renamed(now.path, other);
    await undoLast();
    expect(titles()).toEqual(["Costs", "List"]);
    expect(texts().at(-1)).toMatch(/^Not undone, because it changed since/);
  });

  it("brings a page back from the trash, and puts it there again", async () => {
    await ws().trash("library/plan.md");
    expect(titles()).toEqual(["List"]);
    await undoLast();
    expect(titles()).toEqual(["List", "Plan"]);
    await redoLast();
    expect(titles()).toEqual(["List"]);
  });

  it("never puts a copy in the trash that was written in since", async () => {
    await ws().duplicate("library/plan.md");
    const copy = ws().notes.find((n) => n.path !== "library/plan.md" && n.title.includes("Plan"))!;
    const file = await ws().client!.read(copy.path);
    await ws().client!.saveBody(copy.path, "Words, and more of them.\n", file.hash);
    await undoLast();
    expect(ws().notes.some((n) => n.path === copy.path)).toBe(true);
    expect(texts().at(-1)).toMatch(/^Not undone, because it changed since/);
  });
});
