// What the window keeps an eye on without drawing any of it: the state of
// saving, the backup, and the window's title. Each of them moves with nearly
// every save, so they are here on their own: the window itself, with
// everything in it, is not drawn again for them.

import { useEffect } from "react";

import { useBackupWatch } from "../features/backup/use-backup-status";
import { useActivityWatch } from "../features/health/activity-now";
import { watchWork } from "../features/workspace/work-watch";
import { useWindowTitle } from "./window-title";

export function Watchers(): null {
  useActivityWatch();
  useBackupWatch();
  useWindowTitle();
  useEffect(watchWork, []);
  return null;
}
