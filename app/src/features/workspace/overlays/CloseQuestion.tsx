// The question before something at work is closed (before-close.ts).

import { ConfirmDialog } from "../../../ui/ConfirmDialog";
import { useCloseQuestion } from "../before-close";

export function CloseQuestion() {
  const asked = useCloseQuestion((s) => s.asked);
  if (!asked) return null;
  return (
    <ConfirmDialog title={asked.title} confirm={asked.confirm} onConfirm={() => asked.answer(true)} onClose={() => asked.answer(false)}>
      <p>{asked.text}</p>
    </ConfirmDialog>
  );
}
