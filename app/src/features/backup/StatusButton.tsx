// The status bar's sync item: how the sync stands, and a popover with what to
// do about it. In the browser preview there is no backup to show.

import { useRef } from "react";

import { inDemo } from "../../demo/flag";
import { laterPart } from "../../lib/later";
import { useWorkspace } from "../workspace/store";
import { canBackUp } from "./api";
import { useBackupPopover } from "./popover-state";
import type { Tone } from "./sync-state";
import { useSyncState } from "./use-sync-state";

const StatusPopover = laterPart(() => import("./StatusPopover").then((m) => m.StatusPopover));

export const DOT: Record<Tone, string> = { off: "bg-muted/50", ok: "bg-success", stale: "bg-warning", failing: "bg-danger" };

export function BackupStatusButton() {
  const client = useWorkspace((s) => s.client);
  const sync = useSyncState();
  const open = useBackupPopover((s) => s.open);
  const anchor = useRef<HTMLButtonElement>(null);

  if (!client || (client.kind !== "vault" && !inDemo()) || !canBackUp() || !sync) return null;
  const toggle = (value: boolean) => useBackupPopover.setState({ open: value });
  return (
    <span className="relative shrink-0">
      <button
        ref={anchor}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Sync: ${sync.label}`}
        title={sync.detail || sync.label}
        onClick={() => toggle(!open)}
        className="flex items-center gap-1.5 rounded px-1.5 py-0.5 hover:bg-hover hover:text-ink"
      >
        <span aria-hidden="true" className={`size-2 rounded-full ${DOT[sync.tone]} ${sync.state === "syncing" ? "animate-pulse motion-reduce:animate-none" : ""}`} />
        <span>{sync.label}</span>
      </button>
      {open && <StatusPopover anchor={anchor} onClose={() => toggle(false)} />}
    </span>
  );
}
