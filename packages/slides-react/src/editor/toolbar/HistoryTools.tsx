import type { JSX } from "react";

import { runCommand } from "../commands/index.ts";
import { historyLabel } from "../menus/history-label.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";
import { useUiState } from "../useUi.ts";
import { Group } from "./Group.tsx";
import { CommandButton, ToolButton } from "./ToolButton.tsx";

/** Undo and redo, which say what they would undo, and with `brush` the paint format brush. */
export function HistoryTools({ session, ui, brush }: { session: EditorSession; ui: EditorUi; brush: boolean }): JSX.Element {
  // Only what the buttons show: the two labels, whether each can be done, and whether anything is selected.
  const undoLabel = useEditorValue(session, (state) => state.undoLabel);
  const redoLabel = useEditorValue(session, (state) => state.redoLabel);
  useEditorValue(session, (state) => state.canUndo);
  useEditorValue(session, (state) => state.canRedo);
  const selected = useEditorValue(session, (state) => state.selection.length > 0);
  const { paint, text } = useUiState(ui);
  const ctx = { session, ui };
  // The brush copies the look of what is selected or being typed in; it can always be put down again.
  const canTake = paint !== null || text !== null || selected;
  return (
    <Group id="history">
      <CommandButton id="edit.undo" ctx={ctx} label={historyLabel("Undo", undoLabel)} />
      <CommandButton id="edit.redo" ctx={ctx} label={historyLabel("Redo", redoLabel)} />
      {brush ? <ToolButton icon="paintbrush" label="Paint format" className="ks-tb-paint" on={paint !== null} disabled={!canTake} onClick={() => void runCommand("format.paint", ctx)} /> : null}
    </Group>
  );
}
