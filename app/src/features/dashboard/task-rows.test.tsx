// The vault's to-dos, shared by the dashboards: read once a moment after the
// notes change, not at all for a window that is gone, and not mixed between
// two vaults.

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta, TaskRow, VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { useTaskList, useTaskRows } from "./task-rows";

const row = (text: string): TaskRow => ({ path: "library/a.md", title: "A", icon: null, line: 1, done: false, text, due: null });
const clientOf = (rows: TaskRow[]) => {
  const tasks = vi.fn(async () => rows);
  return { client: { tasks } as unknown as VaultClient, tasks };
};
const notes = (n: number): NoteMeta[] => [{ path: `library/n${n}.md` } as NoteMeta];

beforeEach(() => {
  vi.useFakeTimers();
  useTaskRows.setState({ rows: null });
  useWorkspace.setState({ client: null, notes: [] });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the shared list of to-dos", () => {
  it("is read once, a moment after the notes change, for any number of readers", async () => {
    const { client, tasks } = clientOf([row("one")]);
    useWorkspace.setState({ client, notes: notes(1) });
    const a = renderHook(() => useTaskList());
    const b = renderHook(() => useTaskList());
    await act(async () => void vi.advanceTimersByTime(130));
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(a.result.current?.map((r) => r.text)).toEqual(["one"]);
    expect(b.result.current).toBe(a.result.current);
  });

  it("is not read for a window that has gone before the moment was up", async () => {
    const { client, tasks } = clientOf([row("one")]);
    useWorkspace.setState({ client, notes: notes(1) });
    const hook = renderHook(() => useTaskList());
    hook.unmount();
    await act(async () => void vi.advanceTimersByTime(500));
    expect(tasks).not.toHaveBeenCalled();
  });

  it("is still read for the reader that is left when another one goes", async () => {
    const { client, tasks } = clientOf([row("one")]);
    useWorkspace.setState({ client, notes: notes(1) });
    const first = renderHook(() => useTaskList());
    const second = renderHook(() => useTaskList());
    first.unmount();
    await act(async () => void vi.advanceTimersByTime(130));
    expect(tasks).toHaveBeenCalledTimes(1);
    expect(second.result.current?.map((r) => r.text)).toEqual(["one"]);
  });

  it("forgets the old vault's to-dos when the vault changes, and reads the new one's", async () => {
    const old = clientOf([row("old")]);
    const fresh = clientOf([row("fresh")]);
    useWorkspace.setState({ client: old.client, notes: notes(1) });
    const hook = renderHook(() => useTaskList());
    await act(async () => void vi.advanceTimersByTime(130));
    expect(hook.result.current?.map((r) => r.text)).toEqual(["old"]);
    act(() => useWorkspace.setState({ client: fresh.client, notes: notes(2) }));
    expect(hook.result.current).toBeNull();
    await act(async () => void vi.advanceTimersByTime(130));
    expect(hook.result.current?.map((r) => r.text)).toEqual(["fresh"]);
  });
});
