// "Delete this chat…" on an archived chat: asked first, since it is for good.

import { useState } from "react";

import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { useWorkspace } from "../../workspace/store";
import { useChat } from "../store";

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export function DeleteChat({ chat, onClose }: { chat: { id: string; title: string }; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const remove = async () => {
    setBusy(true);
    const { toast } = useWorkspace.getState();
    try {
      // The backend deletes only what is archived, and keeps a chat whose changes still wait for the person.
      const { skipped } = await useChat.getState().deleteArchived([chat.id]);
      if (skipped[0]) toast(`The chat was kept: ${skipped[0].reason}`, "failed");
    } catch (err) {
      toast(`The chat was not deleted: ${message(err)}`, "failed");
    }
    onClose();
  };
  return (
    <ConfirmDialog title="Delete this chat?" confirm={busy ? "Deleting…" : "Delete chat"} danger busy={busy} onConfirm={() => void remove()} onClose={onClose}>
      <p>“{chat.title}” is deleted for good. This cannot be undone. What it changed in your notes stays.</p>
    </ConfirmDialog>
  );
}
