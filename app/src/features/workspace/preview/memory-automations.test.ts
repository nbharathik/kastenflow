// The preview's automations behave as the app's do, as far as the view can tell.

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { nextTime } from "./automation-samples";
import { MemoryVault } from "./memory-vault";

const vault = () => new MemoryVault({ "library/plan.md": "---\ntitle: Plan\n---\n" });
const WEEK = "automations/weekly-review.md";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the preview's automations", () => {
  it("starts with three samples, one change set that waits and one failure for Health", async () => {
    const v = vault();
    const list = await v.automations();
    expect(list).toHaveLength(3);
    expect(list.map((a) => a.waiting).reduce((a, b) => a + b)).toBe(1);
    expect((await v.vaultHealth()).automations).toMatchObject([{ title: "Sort the inbox", problem: expect.stringContaining("limit") }]);
    // They are no pages of the vault.
    expect((await v.list()).some((n) => n.path.startsWith("automations/"))).toBe(false);
  });

  it("applies what waits once", async () => {
    const v = vault();
    const [run] = (await v.automationRuns(WEEK, 10)).filter((r) => r.state === "waiting");
    const { files } = await v.automationChanges(run!.id);
    const result = await v.automationApply(run!.id);
    expect(result.status).toBe("applied");
    expect((await v.read((result as { paths: string[] }).paths[0]!)).text).toContain(files[0]!.after.split("\n")[0]);
    await expect(v.automationApply(run!.id)).rejects.toThrow("no changes waiting");
  });

  it("runs one at a time, and a stopped run leaves nothing", async () => {
    const v = vault();
    const heard = vi.fn();
    v.onAutomationsChanged(heard);
    const run = await v.automationRun(WEEK);
    await expect(v.automationRun(WEEK)).rejects.toThrow("already running");
    await expect(v.automationApply(run.id)).rejects.toThrow("still running");
    await v.automationStop(run.id);
    await vi.runAllTimersAsync();
    expect((await v.automationRuns(WEEK, 1))[0]!.state).toBe("stopped");
    await v.automationRun(WEEK);
    await vi.runAllTimersAsync();
    expect((await v.automationRuns(WEEK, 1))[0]!.state).toBe("waiting");
    expect(heard).toHaveBeenCalledTimes(4);
  });

  it("turns off what changed, until it is looked at and turned on again", async () => {
    const v = vault();
    const before = (await v.automations()).find((a) => a.path === WEEK)!;
    const after = await v.automationSave(WEEK, before.hash, { ...before.draft!, title: "Friday review" });
    expect(after).toMatchObject({ on: false, changed: true, next: null });
    await expect(v.automationSwitch(WEEK, before.hash, true)).rejects.toThrow("changed since");
    expect(await v.automationSwitch(WEEK, after.hash, true)).toMatchObject({ on: true, changed: false });
    await expect(v.automationSave(WEEK, before.hash, before.draft!)).rejects.toThrow("changed since");
  });

  it("knows when a time comes round next", () => {
    const thursday = new Date(2026, 0, 1, 17, 0).getTime();
    expect(nextTime({ kind: "time", every: "day", at: "16:00" }, thursday)).toBe(new Date(2026, 0, 2, 16, 0).getTime());
    expect(nextTime({ kind: "time", every: "week", days: ["thursday"], at: "16:00" }, thursday)).toBe(new Date(2026, 0, 8, 16, 0).getTime());
    expect(nextTime({ kind: "time", every: "month", day: 31, at: "09:00" }, new Date(2026, 1, 1).getTime())).toBe(new Date(2026, 1, 28, 9, 0).getTime());
    expect(nextTime({ kind: "button" }, thursday)).toBeNull();
  });
});
