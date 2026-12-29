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
    const run = vi.fn(() => true);
    remember("Moved “A” to B", { run, fits: () => false });
    await undoLast();
    expect(run).not.toHaveBeenCalled();
    expect(ws().toasts.at(-1)).toMatchObject({ failed: true, text: "Not undone, because it changed since: Moved “A” to B" });
    expect(useUndo.getState().undone).toEqual([]);
  });

  it("does it again and back, and forgets that once something else is done", async () => {
    let on = true;
    remember("Turned it on", { run: () => !(on = false), again: () => (on = true) });
    await undoLast();
    expect(on).toBe(false);
    await redoLast();
    expect(on).toBe(true);
    await undoLast();
    expect(on).toBe(false);
    remember("Something else", { run: () => true });
    await redoLast();
    expect(on).toBe(false);
    expect(texts().at(-1)).toBe("Nothing to do again");
  });

  it("keeps a step that failed, offers no redo for it, and tries it again", async () => {
    let full = true;
    const run = vi.fn(() => (full ? Promise.reject(new Error("The disk is full")) : Promise.resolve(true)));
    remember("Broken", { run, again: () => true });
    await undoLast();
    const notice = ws().toasts.at(-1)!;
    expect(notice).toMatchObject({ failed: true, text: "Not undone: Broken. The disk is full", action: { label: "Try again" } });
    expect(useUndo.getState().undone).toEqual([]);
    expect(useUndo.getState().done.map((s) => s.text)).toEqual(["Broken"]);
    full = false;
    await notice.action!.run();
    expect(run).toHaveBeenCalledTimes(2);
    expect(useUndo.getState().done).toEqual([]);
    expect(texts()).toEqual(["Undone: Broken"]);
  });

  it("takes no answer, or false, for a failure, with the reason that was given", async () => {
    remember("Silent", { run: (() => undefined) as never });
    await undoLast();
    expect(texts().at(-1)).toBe("Not undone: Silent");
    remember("Refused", {
      run: (say) => {
        say("Another program holds the file", "failed");
        return false;
      },
    });
    await undoLast();
    expect(texts().at(-1)).toBe("Not undone: Refused. Another program holds the file");
    expect(useUndo.getState().done.map((s) => s.text)).toEqual(["Silent", "Refused"]);
  });

  it("goes past a step that fails again and again, and leaves its place to it", async () => {
    const older = vi.fn(() => true);
    remember("Older", { run: older });
    remember("Stuck", { run: () => false });
    await undoLast();
    await undoLast();
    expect(older).not.toHaveBeenCalled();
    await undoLast();
    expect(older).toHaveBeenCalledTimes(1);
    expect(useUndo.getState().done.map((s) => s.text)).toEqual(["Stuck"]);
  });

  it("does not take what is done meanwhile for its own way back", async () => {
    let finish = (_: boolean) => {};
    const other = vi.fn(() => true);
    remember("Slow", { run: () => new Promise<boolean>((done) => (finish = done)), again: () => true });
    const undoing = undoLast();
    ws().toast("Something new", { label: "Undo", run: other });
    finish(true);
    await undoing;
    expect(ws().toasts.map((t) => [t.text, t.action?.label])).toEqual([
      ["Something new", "Undo"],
      ["Undone: Slow", undefined],
    ]);
    expect(useUndo.getState().done.map((s) => s.text)).toEqual(["Something new"]);
    await undoLast();
    expect(other).toHaveBeenCalledTimes(1);
  });

  it("leaves the steps of the next vault alone when one still runs", async () => {
    let finish = (_: boolean) => {};
    remember("Slow", { run: () => new Promise<boolean>((done) => (finish = done)), again: () => true });
    const undoing = undoLast();
    await ws().connect({ client: new MemoryVault({}, kept) });
    finish(true);
    await undoing;
    expect(useUndo.getState()).toEqual({ done: [], undone: [] });
  });

  it("keeps the last twenty, and none of another vault", async () => {
    for (let i = 0; i < STEPS + 5; i++) remember(`Step ${i}`, { run: () => true });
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

  it("offers to try again what could not be put in the trash, moved or renamed", async () => {
    const { client } = ws();
    const failing = vi.spyOn(client!, "trash").mockRejectedValueOnce(new Error("Another program holds the file"));
    await ws().trash("library/plan.md");
    const notice = ws().toasts.at(-1)!;
    expect(notice).toMatchObject({ failed: true, action: { label: "Try again" } });
    await notice.action!.run();
    expect(failing).toHaveBeenCalledTimes(2);
    expect(titles()).toEqual(["List"]);
  });

  it("puts a card that was made a page back in the Inbox as a card, and does it again", async () => {
    const note = await ws().client!.create({ kind: "card", title: "Thought", date: "2026-09-24", body: "Words\n" });
    await ws().refresh();
    expect(note.meta.path).toMatch(/^inbox\//);
    await ws().convert(note.meta.path, "page");
    expect(ws().notes.find((n) => n.title === "Thought")).toMatchObject({ kind: "page", path: expect.stringMatching(/^library\//) });
    await undoLast();
    expect(ws().notes.find((n) => n.title === "Thought")).toMatchObject({ kind: "card", path: note.meta.path });
    await redoLast();
    expect(ws().notes.find((n) => n.title === "Thought")?.kind).toBe("page");
    await undoLast();
    expect(ws().notes.find((n) => n.title === "Thought")?.path).toBe(note.meta.path);
  });

  it("goes on with the second half when only the move to the Inbox failed", async () => {
    const note = await ws().client!.create({ kind: "card", title: "Thought", date: "2026-09-24" });
    await ws().refresh();
    await ws().convert(note.meta.path, "page");
    vi.spyOn(ws().client!, "moveToInbox").mockRejectedValueOnce(new Error("Another program holds the file"));
    await undoLast();
    expect(texts().at(-1)).toMatch(/^Not undone: .*Another program holds the file/);
    await undoLast();
    expect(ws().notes.find((n) => n.title === "Thought")).toMatchObject({ kind: "card", path: note.meta.path });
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
