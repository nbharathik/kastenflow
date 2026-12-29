// The calls about automations, fetched when the first one is made: the window
// starts without them, and a vault that has none never needs them.

import type { AutomationOps } from "./automation-types";

const fetched = () => import("./automations-tauri").then((m) => m.tauriAutomations);

type Call = Exclude<keyof AutomationOps, "onAutomationsChanged">;

// An object, so that the compiler says when a call is missing here.
const CALLS: Record<Call, 1> = {
  automations: 1,
  automationSave: 1,
  automationTrash: 1,
  automationSwitch: 1,
  automationTry: 1,
  automationRun: 1,
  automationStop: 1,
  automationRuns: 1,
  automationChanges: 1,
  automationApply: 1,
  automationRecalc: 1,
  automationDiscard: 1,
  automationEngines: 1,
  automationEstimate: 1,
};

const later =
  (name: Call) =>
  async (...args: unknown[]) =>
    ((await fetched())[name] as (...args: unknown[]) => unknown)(...args);

export const laterAutomations = {
  ...Object.fromEntries((Object.keys(CALLS) as Call[]).map((name) => [name, later(name)])),
  onAutomationsChanged(heard) {
    let gone = false;
    let stop = () => {};
    void fetched().then((calls) => {
      if (!gone) stop = calls.onAutomationsChanged(heard);
    });
    return () => {
      gone = true;
      stop();
    };
  },
} as AutomationOps;
