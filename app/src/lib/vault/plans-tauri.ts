// Plans for a project through Tauri commands.

import { invoke } from "@tauri-apps/api/core";

import type { CheckedPlan, PlanApplied, PlanOps } from "./plan-types";

export const tauriPlans: PlanOps = {
  checkPlan: (proposal) => invoke<CheckedPlan>("check_plan", { proposal }),
  tidyProject: (project) => invoke<CheckedPlan>("tidy_project", { project }),
  applyPlan: (source, ticked) => invoke<PlanApplied>("apply_plan", { ...source, ticked }),
};
