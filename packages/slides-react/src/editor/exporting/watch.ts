// The export that is running, kept apart from the state of the window: it changes with every slide that is drawn, and only the title
// bar's small sign of it should be drawn again for that.

import type { Progress } from "../../export/job.ts";

export interface RunningExport extends Progress {
  /** Stops it; null once it cannot be stopped any more, because the file is being saved. */
  cancel: (() => void) | null;
}

export class ExportWatch {
  private now: RunningExport | null = null;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** How far the export is; null when none is running. */
  getSnapshot = (): RunningExport | null => this.now;

  show(now: RunningExport | null): void {
    this.now = now;
    for (const listener of [...this.listeners]) listener();
  }
}
