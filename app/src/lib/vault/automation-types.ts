// Automations as the vault client offers them. Their shapes are the feature's
// own (features/automations/types.ts); these are the calls.

import type { Automation, Draft, EngineInfo, Estimate, Run, Trial } from "../../features/automations/types";
import type { ApplyResult, ChangesView, Recalculated } from "../../features/chat/types";
import type { DraftRule } from "./draft-rule";

export interface AutomationOps {
  automations(): Promise<Automation[]>;
  /** Makes one (no path and hash), or changes the one at `path`, refused when it changed since `hash`. */
  automationSave(path: string | null, hash: string | null, draft: Draft): Promise<Automation>;
  automationTrash(path: string): Promise<void>;
  /** Turns on exactly the file that was looked at (`hash`), or turns it off. */
  automationSwitch(path: string, hash: string, on: boolean): Promise<Automation>;
  /** What a run would do; changes nothing and asks no model. */
  automationTry(draft: Draft): Promise<Trial>;
  /** Runs one now; resolves once it has begun. Refused while it runs. */
  automationRun(path: string): Promise<Run>;
  automationStop(run: string): Promise<void>;
  /** The history, newest first: of one automation, or of all. */
  automationRuns(path: string | null, limit: number): Promise<Run[]>;
  /** What a run holds to look at; empty for one without changes. */
  automationChanges(run: string): Promise<ChangesView>;
  /** Writes what a run holds as one commit, or says which files changed since. */
  automationApply(run: string): Promise<ApplyResult>;
  /** Plans what a run holds again, on the vault as it is now. */
  automationRecalc(run: string): Promise<Recalculated>;
  automationDiscard(run: string): Promise<void>;
  automationEngines(): Promise<EngineInfo[]>;
  automationEstimate(draft: Draft): Promise<Estimate>;
  /** Hears that a file or a run changed; returns how to stop hearing. */
  onAutomationsChanged(heard: () => void): () => void;
}

/** What a call about a draft does, for each call of `AutomationOps`. */
export const AUTOMATION_RULES = {
  automations: "pass",
  automationSave: "pass",
  automationTrash: "pass",
  automationSwitch: "pass",
  automationTry: "pass",
  automationRun: "pass",
  automationStop: "pass",
  automationRuns: "pass",
  automationChanges: "pass",
  automationApply: "pass",
  automationRecalc: "pass",
  automationDiscard: "pass",
  automationEngines: "pass",
  automationEstimate: "pass",
  onAutomationsChanged: "pass",
} as const satisfies Record<keyof AutomationOps, DraftRule>;
