// Running what a bar for picked pages does: one thing at a time, with what is
// done meanwhile in the bar's words ("Moving 100 of 250…") and one notice with
// one Undo at the end. Shared by the bar and the sidebar's small one.

import { useRef, useState } from "react";

import { announce, type BulkDeps, type Done } from "../../library/bulk";
import type { Planned } from "../../tags/views/table/bulk-changes";
import { useWorkspace } from "../../workspace/store";
import { bulkDeps } from "../page-by-page";
import { runAll, tellAll, type Ran, type Told } from "../run-all";

export interface Change extends Omit<Told, "noun"> {
  /** What the bar says while it runs: "Moving". */
  verb: string;
  /** The commit's summary. */
  reason: string;
  /** What the notice says once it ran, where that depends on how it went. */
  told?(ran: Ran): Partial<Told>;
}

export interface Bulk {
  /** What is being done, or null. */
  busy: string | null;
  /** Makes the planned changes, a commit for each hundred. True when all were made. */
  change(planned: Planned, how: Change): Promise<boolean>;
  /** Goes page by page, for what a commit of many cannot hold. True when it ran. */
  each(verb: string, action: (deps: BulkDeps) => Promise<Done>): Promise<boolean>;
}

export function useBulk(noun: string): Bulk {
  const [busy, setBusy] = useState<string | null>(null);
  const running = useRef(false);

  async function run(verb: string, work: (progress: (done: number, total: number) => void) => Promise<boolean>): Promise<boolean> {
    if (running.current) return false;
    running.current = true;
    setBusy(`${verb}…`);
    try {
      return await work((done, total) => total > 1 && done < total && setBusy(`${verb} ${done.toLocaleString()} of ${total.toLocaleString()}…`));
    } catch (err) {
      // They stay picked, so it can be tried again.
      useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
      return false;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  return {
    busy,
    change: (planned, { verb, reason, told, ...say }) => {
      if (planned.changes.length === 0) {
        useWorkspace.getState().toast(`Nothing to change: the picked ${noun}s are already like that.`);
        return Promise.resolve(false);
      }
      return run(verb, async (progress) => {
        const ran = await runAll(planned.changes, { reason, progress });
        return tellAll(ran, { noun, ...say, ...told?.(ran) });
      });
    },
    each: (verb, action) =>
      run(verb, async (progress) => {
        const deps = bulkDeps(noun, progress);
        if (!deps) return false;
        announce(await action(deps), useWorkspace.getState().toast);
        return true;
      }),
  };
}
