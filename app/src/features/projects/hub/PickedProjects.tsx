// What can be done with several projects at once, the same in the list and the
// gallery: the bar while some are picked, and the question before they go to
// the trash.

import { useState } from "react";

import type { ProjectSummary } from "../../../lib/vault/project-types";
import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { PickAction, PickBar, PickDivider } from "../../../ui/PickBar";
import { announce, trashAll } from "../../library/bulk";
import { useWorkspace } from "../../workspace/store";
import { ProjectsTake } from "../trash/ProjectsTake";

interface BarProps {
  count: number;
  total: number;
  onPickAll(): void;
  onClear(): void;
  onAsk(kind: "status" | "date"): void;
  onPin(): void;
  onTrash(): void;
}

export function PickedBar({ count, total, onPickAll, onClear, onAsk, onPin, onTrash }: BarProps) {
  return (
    <PickBar label="Picked projects" count={count} total={total} onPickAll={onPickAll} onClear={onClear}>
      <PickAction label="Status" keys="S" onPress={() => onAsk("status")} />
      <PickAction label="Review day" keys="D" onPress={() => onAsk("date")} />
      <PickAction label="Pin" keys="P" onPress={onPin} />
      <PickDivider />
      <PickAction label="Trash" keys="Del" danger onPress={onTrash} />
    </PickBar>
  );
}

/** The question before several projects go: what each takes along. They go one by one, with one notice and one Undo. */
export function TrashMany({ projects, onClose, onDone }: { projects: readonly ProjectSummary[]; onClose(): void; onDone(): void }) {
  const [busy, setBusy] = useState(false);
  const paths = projects.map((s) => s.path);
  const go = async () => {
    const ws = useWorkspace.getState();
    if (!ws.client) return;
    setBusy(true);
    try {
      const done = await trashAll(
        {
          client: ws.client,
          notes: () => useWorkspace.getState().notes,
          noteChanged: ws.noteChanged,
          refresh: ws.refresh,
          move: (path, project) => ws.move(path, project, true),
          trash: (path) => ws.trash(path, true),
          noun: "project",
        },
        paths,
      );
      announce(done, ws.toast);
      onDone();
    } catch (err) {
      ws.toast(err instanceof Error ? err.message : String(err), "failed");
    }
    onClose();
  };
  return (
    <ConfirmDialog title={`Move ${projects.length} projects to the trash?`} confirm="Move to trash" danger alert busy={busy} onConfirm={() => void go()} onClose={onClose}>
      <ProjectsTake paths={paths} />
      <p>They stay whole there: Undo, or Restore in Trash, puts everything back.</p>
    </ConfirmDialog>
  );
}
