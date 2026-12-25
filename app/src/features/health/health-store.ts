// The vault's health in the window: the report, read when asked for (the status
// area, the health page) and kept until the next reading, and the problems of
// the last check run here. Looking changes nothing in the vault; a check
// reads every file and writes only its own note of when it ran.

import { create } from "zustand";

import { keepSame } from "../../lib/keep-same";
import type { ActivityFacts, Health } from "../../lib/vault/health-types";
import type { Problem, VerifyReport } from "../../lib/vault/types";
import { tellAway } from "../rescue/state";
import { useWorkspace } from "../workspace/store";
import type { Repair } from "./health-sections";

interface HealthState {
  health: Health | null;
  /** What the status bar shows (the light look; the whole report is `health`). */
  activity: ActivityFacts | null;
  /** The problems of the last check run in this window; none before one is. */
  report: VerifyReport | null;
  /** Why the last reading failed; the report before it stays. */
  error: string | null;
  refresh(): Promise<void>;
  /** Reads only what the status bar shows: cheap enough to run after every save. */
  refreshActivity(): Promise<void>;
  /** Checks the vault (the core's verify) and keeps what it found; throws what went wrong. */
  check(): Promise<VerifyReport | null>;
  /** Takes what a repair has put right off the last check's list, so that it is not offered twice. */
  repaired(repair: Repair): void;
}

/** Whether `repair` has put `problem` right: a page made is there for every link to its title. */
export function putRight(repair: Repair, problem: Problem): boolean {
  if (repair.kind === "create-page") return problem.kind === "unresolved-link" && problem.detail.toLowerCase().startsWith(`[[${repair.title.toLowerCase()}]]`);
  return repair.kind === "redraw-picture" && problem.kind === "diagram-picture" && problem.path === `${repair.diagram}.svg`;
}

/** Readings can cross; only the newest one is kept. */
let latest = 0;
let latestActivity = 0;

export const useHealth = create<HealthState>()((set, get) => ({
  health: null,
  activity: null,
  report: null,
  error: null,
  async refresh() {
    const ticket = ++latest;
    const client = useWorkspace.getState().client;
    if (!client) return set({ health: null, activity: null, report: null, error: null });
    try {
      const health = await client.vaultHealth();
      if (ticket === latest) set({ health, error: null });
    } catch (err) {
      if (ticket === latest) set({ error: err instanceof Error ? err.message : String(err) });
    }
  },
  async refreshActivity() {
    const ticket = ++latestActivity;
    const client = useWorkspace.getState().client;
    if (!client) return set({ activity: null });
    try {
      const activity = await client.vaultActivity();
      if (ticket !== latestActivity) return;
      // What went wrong with a file of KastenFlow's own and was put right is said once.
      const told = get().activity?.notices ?? [];
      for (const notice of activity.notices ?? []) if (!told.includes(notice)) useWorkspace.getState().toast(notice);
      set({ activity: keepSame(get().activity, activity) });
      tellAway(activity);
    } catch {
      // Keep the last reading; the next beat tries again.
    }
  },
  async check() {
    const client = useWorkspace.getState().client;
    if (!client) return null;
    const report = await client.verify();
    set({ report });
    await get().refresh();
    return report;
  },
  repaired(repair) {
    const { report } = get();
    // The whole vault is not read again for it.
    if (report) set({ report: { ...report, problems: report.problems.filter((problem) => !putRight(repair, problem)) } });
  },
}));

// What was read of one vault says nothing about the next one opened.
useWorkspace.subscribe((now, was) => {
  if (now.client !== was.client) useHealth.setState({ health: null, activity: null, report: null, error: null });
});
