// Task pages and to-do lines picked together are one step to take back.

import { beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta, TaskRow, VaultClient } from "../../../lib/vault/types";
import { useWorkspace } from "../../workspace/store";
import { undoLast, useUndo } from "../../workspace/undo";
import { projectNote } from "../hub/test-support";
import { setStatus } from "./actions";
import { lineItems, noteItem, taskKeys } from "./model";

const PAGE = "projects/trip/pages/pack.md";
const PLAN = "projects/trip/pages/plan.md";

describe("changing task pages and to-do lines together", () => {
  const ticked: boolean[] = [];
  const undone: string[] = [];
  const page: NoteMeta = projectNote("trip", "Pack", { path: PAGE, kind: "page", tags: ["task"], props: { status: "Todo" } });
  const line = { path: PLAN, line: 0, text: "Call the bank", done: false, due: null, title: "Plan", project: "trip" } as unknown as TaskRow;

  beforeEach(() => {
    ticked.length = undone.length = 0;
    useUndo.setState({ done: [], undone: [] });
    const plan = projectNote("trip", "Plan", { path: PLAN, kind: "page" });
    const file = { meta: plan, text: "- [ ] Call the bank", hash: "h" };
    const client = {
      kind: "vault",
      label: "test",
      list: vi.fn(async () => [page, plan]),
      tasks: vi.fn(async () => [line]),
      tagSchemas: vi.fn(async () => []),
      noteTasks: vi.fn(async () => ({ note: file, tasks: [{ ...line, done: ticked.at(-1) ?? false }] })),
      setTask: vi.fn(async (_path: string, _line: number, done: boolean) => {
        ticked.push(done);
        return { note: file, next: null, takenBack: false };
      }),
      runBatch: vi.fn(async (changes: unknown[]) => ({ changes: changes.length, results: [], commit: "c1" })),
      undoCommit: vi.fn(async (commit: string) => {
        undone.push(commit);
        return { paths: [PAGE], commit: "c2" };
      }),
    };
    useWorkspace.setState({ client: client as unknown as VaultClient, notes: [page, plan], toasts: [], refresh: vi.fn(async () => {}) });
  });

  it("gives one notice, and one Undo takes both back", async () => {
    const keys = taskKeys(null);
    await setStatus([noteItem(page, keys), ...lineItems([line])], "done", keys);
    const { toasts } = useWorkspace.getState();
    expect(toasts.map((t) => t.text)).toEqual([`Set 2 tasks to ${keys.words.done}`]);
    expect(useUndo.getState().done).toHaveLength(1);
    await undoLast();
    expect(ticked).toEqual([true, false]);
    expect(undone).toEqual(["c1"]);
  });
});
