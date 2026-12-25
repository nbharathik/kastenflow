// The question before something goes off the web: what stops, and what may stay with others.

import { useState } from "react";

import { ConfirmDialog } from "../../ui/ConfirmDialog";
import { takenBackWords } from "./model";
import { takeBack } from "./take-back";
import type { PublishedItem } from "./types";

export function TakeBack({ item, publicly, onClose, onDone }: { item: PublishedItem; publicly: boolean; onClose(): void; onDone?(): void }) {
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    const worked = await takeBack(item);
    setBusy(false);
    onClose();
    if (worked) onDone?.();
  };
  return (
    <ConfirmDialog title={`Take “${item.title}” off the web?`} confirm={busy ? "Taking back…" : "Take back"} danger busy={busy} onConfirm={() => void run()} onClose={onClose}>
      <p>{takenBackWords(publicly)}</p>
      <p>Nothing changes in your vault.</p>
    </ConfirmDialog>
  );
}
