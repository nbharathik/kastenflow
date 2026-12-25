// The automation calls reach the commands the app's backend registers, with the arguments it reads.

import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn(async (..._args: unknown[]) => ({}));
const unlisten = vi.fn();
const listen = vi.fn(async (_event: string, _heard: () => void) => unlisten);
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...args: unknown[]) => invoke(...args) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: (event: string, heard: () => void) => listen(event, heard) }));

import type { Draft } from "../../features/automations/types";
import { laterAutomations } from "./automations-later";
import { tauriAutomations } from "./automations-tauri";

const DRAFT: Draft = { title: "Week", when: { kind: "button" }, steps: [], prompt: "", limits: { turns: 1, minutes: 1, tokens: 1000, dollars: 0.5, "runs-a-day": 1 }, withoutReview: false };

beforeEach(() => invoke.mockClear());

describe("the automation calls", () => {
  it("send a file with the hash it was read by, and a new one without", async () => {
    await tauriAutomations.automationSave(null, null, DRAFT);
    expect(invoke).toHaveBeenLastCalledWith("automation_save", { path: null, hash: null, draft: DRAFT });
    await tauriAutomations.automationSwitch("automations/week.md", "h", true);
    expect(invoke).toHaveBeenLastCalledWith("automation_switch", { path: "automations/week.md", hash: "h", on: true });
  });

  it("name a run by its id", async () => {
    for (const [call, command] of [
      ["automationStop", "automation_stop"],
      ["automationChanges", "automation_changes"],
      ["automationApply", "automation_apply"],
      ["automationRecalc", "automation_recalc"],
      ["automationDiscard", "automation_discard"],
    ] as const) {
      await tauriAutomations[call]("r1");
      expect(invoke).toHaveBeenLastCalledWith(command, { run: "r1" });
    }
    await tauriAutomations.automationRuns(null, 20);
    expect(invoke).toHaveBeenLastCalledWith("automation_runs", { path: null, limit: 20 });
  });

  it("hear that something changed until they stop", async () => {
    const heard = vi.fn();
    const stop = tauriAutomations.onAutomationsChanged(heard);
    expect(listen.mock.calls[0]![0]).toBe("automations-changed");
    listen.mock.calls[0]![1]();
    expect(heard).toHaveBeenCalledExactlyOnceWith();
    stop();
    await vi.waitFor(() => expect(unlisten).toHaveBeenCalledOnce());
  });

  it("are the same when they are fetched with the first call", async () => {
    expect(Object.keys(laterAutomations).sort()).toEqual(Object.keys(tauriAutomations).sort());
    await laterAutomations.automationRuns("automations/week.md", 5);
    expect(invoke).toHaveBeenLastCalledWith("automation_runs", { path: "automations/week.md", limit: 5 });
    listen.mockClear();
    unlisten.mockClear();
    const stop = laterAutomations.onAutomationsChanged(() => {});
    await vi.waitFor(() => expect(listen).toHaveBeenCalledOnce());
    stop();
    await vi.waitFor(() => expect(unlisten).toHaveBeenCalledOnce());
    // Stopped before the calls are there, it never listens.
    laterAutomations.onAutomationsChanged(() => {})();
    await new Promise((done) => setTimeout(done));
    expect(listen).toHaveBeenCalledOnce();
  });
});
