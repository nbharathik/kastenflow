// What the status bar says, for a window without one. All well is not said.
// A problem stands in the first pane's row until it is gone; so do an
// import that goes on meanwhile and an update that waits for a restart. The backup's and the notices' lists open
// at the foot of the window.

import { lazy, Suspense } from "react";

import { useBackupPopover } from "../features/backup/popover-state";
import { ActivityStatus } from "../features/health/ActivityStatus";
import type { ActivityState } from "../features/health/activity";
import { useActivity } from "../features/health/activity-now";
import { ImportStatus } from "../features/import/ImportStatus";
import { UpdatePill } from "../features/updates/UpdatePill";
import { useUpdates } from "../features/updates/store";
import { NoticesList } from "../features/workspace/overlays/NoticeList";
import { useNoticeLog } from "../features/workspace/notices";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import { useShell } from "../lib/store";
import { useSidebarShown } from "./sidebar/shown";

const StatusPopover = lazy(() => import("../features/backup/StatusPopover").then((m) => ({ default: m.StatusPopover })));

/** Said wherever the window is; the rest only where the sidebar, which says it too, is hidden. */
const ALWAYS: readonly ActivityState[] = ["failed", "external"];
const WITHOUT_SIDEBAR: readonly ActivityState[] = [...ALWAYS, "proposed", "stale"];

/** Whether there is no status bar now: it is off, or focus mode hides it. */
export const useNoStatusBar = (): boolean => {
  const focus = useShell((s) => s.focusMode);
  return !usePrefs((s) => s.statusBar) || focus;
};

/** The problem to look at, and what goes on meanwhile, in a pane's row. */
export function Trouble() {
  const none = useNoStatusBar();
  const sidebar = useSidebarShown();
  const focus = useShell((s) => s.focusMode);
  const { state } = useActivity();
  const waits = useUpdates((s) => s.phase === "ready" || s.phase === "installing");
  if (!none) return null;
  return (
    <>
      {(focus || sidebar ? ALWAYS : WITHOUT_SIDEBAR).includes(state) && <ActivityStatus />}
      {!focus && <ImportStatus />}
      {waits && !focus && <UpdatePill />}
    </>
  );
}

/** The backup's state and the last notices, asked for by a command, a notice or the vault's menu. */
export function StatusLists() {
  const none = useNoStatusBar();
  const client = useWorkspace((s) => s.client);
  const backup = useBackupPopover((s) => s.open);
  const notices = useNoticeLog((s) => s.open);
  if (!none || !client || (!backup && !notices)) return null;
  return (
    <>
      <div className="fixed bottom-3 left-3 z-50">
        {backup && (
          <Suspense fallback={null}>
            <StatusPopover side="left" onClose={() => useBackupPopover.setState({ open: false })} />
          </Suspense>
        )}
      </div>
      <div className="fixed bottom-2 right-3 z-50">{notices && <NoticesList />}</div>
    </>
  );
}
