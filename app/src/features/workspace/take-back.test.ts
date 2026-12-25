// The Undo of a notice whose change is one commit in history.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Undone, VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "./store";
import { forgetSteps, undoCommitted } from "./undo";

const undoCommit = vi.fn<(commit: string) => Promise<Undone>>();
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);
const latest = () => useWorkspace.getState().toasts.at(-1)!;

/** Shows the notice of a change and presses its Undo. */
async function pressUndo(then?: () => unknown): Promise<void> {
  useWorkspace.getState().toast("Added the kit", undoCommitted("c0ffee", { said: "Took the kit back out", then }));
  await latest().action!.run();
}

beforeEach(() => {
  undoCommit.mockReset();
  forgetSteps();
  useWorkspace.setState({ client: { undoCommit } as unknown as VaultClient, toasts: [] });
});

describe("the Undo of a notice", () => {
  it("takes the change back, has what shows it read again, and then says so", async () => {
    const steps: string[] = [];
    undoCommit.mockImplementation(async (commit) => (steps.push(`undo ${commit}`), { reverted: [commit], conflict: null }));
    await pressUndo(() => steps.push("read again"));
    expect(toasts()).toEqual(["Took the kit back out"]);
    expect(steps).toEqual(["undo c0ffee", "read again"]);
  });

  it("says it is not undone when a page changed since, and never that it was", async () => {
    const then = vi.fn();
    undoCommit.mockResolvedValue({ reverted: [], conflict: { commit: "x", summary: "edit: Plan", path: "library/plan.md", detail: "Edited since" } });
    await pressUndo(then);
    expect(toasts()).toEqual(["Not undone: library/plan.md changed since (edited since)."]);
    expect(latest().failed).toBe(true);
    expect(then).not.toHaveBeenCalled();
  });

  it("says it is undone although what shows it could not be read again", async () => {
    undoCommit.mockResolvedValue({ reverted: ["c0ffee"], conflict: null });
    await pressUndo(() => Promise.reject(new Error("The list could not be read")));
    expect(toasts()).toEqual(["Took the kit back out"]);
  });

  it("says what was not undone and why, and can be tried again", async () => {
    undoCommit.mockRejectedValueOnce(new Error("The disk is full")).mockResolvedValue({ reverted: ["c0ffee"], conflict: null });
    await pressUndo(() => undefined);
    expect(toasts()).toEqual(["Not undone: Added the kit. The disk is full"]);
    expect(latest().failed).toBe(true);
    expect(latest().action!.label).toBe("Try again");
    await latest().action!.run();
    expect(toasts().at(-1)).toBe("Took the kit back out");
  });

  it("is not offered for a change that left no commit", () => {
    expect(undoCommitted(null, { said: "Took the kit back out" })).toBeUndefined();
  });
});
