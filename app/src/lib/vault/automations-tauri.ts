// Automations through Tauri commands (app/src-tauri/src/automations/commands.rs).

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

import type { Automation, EngineInfo, Estimate, Run, Trial } from "../../features/automations/types";
import type { ApplyResult, ChangesView, Recalculated } from "../../features/chat/types";
import type { AutomationOps } from "./automation-types";

export const tauriAutomations: AutomationOps = {
  automations: () => invoke<Automation[]>("automations"),
  automationSave: (path, hash, draft) => invoke<Automation>("automation_save", { path, hash, draft }),
  automationTrash: (path) => invoke<void>("automation_trash", { path }),
  automationSwitch: (path, hash, on) => invoke<Automation>("automation_switch", { path, hash, on }),
  automationTry: (draft) => invoke<Trial>("automation_try", { draft }),
  automationRun: (path) => invoke<Run>("automation_run", { path }),
  automationStop: (run) => invoke<void>("automation_stop", { run }),
  automationRuns: (path, limit) => invoke<Run[]>("automation_runs", { path, limit }),
  automationChanges: (run) => invoke<ChangesView>("automation_changes", { run }),
  automationApply: (run) => invoke<ApplyResult>("automation_apply", { run }),
  automationRecalc: (run) => invoke<Recalculated>("automation_recalc", { run }),
  automationDiscard: (run) => invoke<void>("automation_discard", { run }),
  automationEngines: () => invoke<EngineInfo[]>("automation_engines"),
  automationEstimate: (draft) => invoke<Estimate>("automation_estimate", { draft }),
  onAutomationsChanged: (heard) => {
    const stop = listen("automations-changed", () => heard());
    return () => void stop.then((fn) => fn(), () => {});
  },
};
