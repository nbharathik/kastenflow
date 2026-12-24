import { beforeEach, describe, expect, it, vi } from "vitest";

import type { Undone, VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "./store";
import { undoNotice } from "./undo-notice";

const undoCommit = vi.fn<(commit: string) => Promise<Undone>>();
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(() => {
  undoCommit.mockReset();
  useWorkspace.setState({ client: { undoCommit } as unknown as VaultClient, toasts: [] });
});

describe("the Undo of a notice", () => {
  it("takes the change back, has what shows it read again, and then says so", async () => {
    const steps: string[] = [];
    undoCommit.mockImplementation(async (commit) => (steps.push(`undo ${commit}`), { reverted: [commit], conflict: null }));
    undoNotice("c0ffee", "Took the kit back out", () => steps.push("read again"))!.run();
    await vi.waitFor(() => expect(toasts()).toEqual(["Took the kit back out"]));
    expect(steps).toEqual(["undo c0ffee", "read again"]);
  });

  it("says it is not undone when a page changed since, and never that it was", async () => {
    const after = vi.fn();
    undoCommit.mockResolvedValue({ reverted: [], conflict: { commit: "x", summary: "edit: Plan", path: "library/plan.md", detail: "Edited since" } });
    undoNotice("c0ffee", "Took the kit back out", after)!.run();
    await vi.waitFor(() => expect(toasts()).toEqual(["Not undone: library/plan.md changed since (edited since)."]));
    expect(after).not.toHaveBeenCalled();
  });

  it("says what went wrong", async () => {
    undoCommit.mockRejectedValue(new Error("The disk is full"));
    undoNotice("c0ffee", "Took the kit back out")!.run();
    await vi.waitFor(() => expect(toasts()).toEqual(["The disk is full"]));
  });

  it("is not offered for a change that left no commit", () => {
    expect(undoNotice(null, "Took the kit back out")).toBeUndefined();
  });
});
