// Home's "Needs you": a line and a button for each thing that waits for the
// person. With nothing waiting it is not drawn.

import { useMemo } from "react";

import { useCalmOrder } from "../../../lib/calm-order";
import { useKeptList } from "../../../lib/kept-list";
import { useShell } from "../../../lib/store";
import { useToday } from "../../../lib/use-today";
import { Icon } from "../../../ui/Icon";
import type { SyncState } from "../../backup/sync-state";
import { runSyncAction } from "../../backup/sync-actions";
import { useSyncState } from "../../backup/use-sync-state";
import { useProjectLists } from "../../workspace/project-actions";
import { useVaultStatus } from "../../workspace/status";
import { howFrom, useWorkspace, type OpenHow } from "../../workspace/store";
import { useAgentDigest } from "../agents-digest";
import { Section } from "../Section";
import { needsOf, readNeed, type Need } from "./model";

const idOf = (need: Need) => need.id;
const KEPT = { name: "needs", idOf, read: readNeed };

function useNeeds(): readonly Need[] {
  const vault = useWorkspace((s) => s.client?.label ?? null);
  const ready = useWorkspace((s) => s.ready);
  const notes = useWorkspace((s) => s.notes);
  const { active } = useProjectLists();
  const failed = useShell((s) => Object.entries(s.saveStates).flatMap(([path, state]) => (state === "failed" ? [path] : [])).sort().join("\n"));
  const synced = useSyncState();
  // Said anew on every draw; the list is made anew only when it says something else.
  const syncSays = JSON.stringify(synced);
  const known = useVaultStatus((s) => s.status !== null);
  const { digest, error } = useAgentDigest();
  const today = useToday();
  const live = useMemo(
    () => (ready && known && (digest !== null || error !== null) ? needsOf({ notes, projects: active, unsaved: failed ? failed.split("\n") : [], sync: JSON.parse(syncSays) as SyncState | null, agents: digest, today }) : null),
    [ready, known, notes, active, failed, syncSays, digest, error, today],
  );
  return useKeptList(live, { ...KEPT, vault }).items;
}

/** Does what a line's button says; the state of now decides, not the one the line was drawn with. */
export function answer(need: Need, sync: ReturnType<typeof useSyncState>, how: OpenHow): void {
  const { go, openPath } = useWorkspace.getState();
  if (need.path) return openPath(need.path, how);
  if (need.kind === "sync") return void (sync?.action && runSyncAction(sync.action.id));
  go({ view: need.kind === "agents" ? "review" : need.kind === "inbox" ? "inbox" : "projects" }, how);
}

export function Needs() {
  const needs = useNeeds();
  const sync = useSyncState();
  const { rows, section } = useCalmOrder(needs, idOf);
  if (rows.length === 0) return null;
  return (
    <Section name="Needs you" count={rows.length} section={section}>
      <ul className="kasten-part-rows">
        {rows.map((need) => (
          <li key={need.id}>
            <button type="button" data-rove="" className="kasten-part-row" onClick={(event) => answer(need, sync, howFrom(event))}>
              <Icon name={need.icon} className="size-4 text-muted" />
              <span className="kasten-part-row-text" title={need.text}>
                {need.text}
              </span>
              <span className="kasten-part-row-act">{need.act}</span>
            </button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
