import { type JSX, useMemo } from "react";

import { type CommandContext, runCommand } from "../commands/index.ts";
import { commandItem, groups } from "../menus/build.ts";
import type { EditorSession } from "../session/session.ts";
import type { MenuItem } from "../ui/Menu.tsx";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";

/** Export and the printer, for the More menu of a narrow bar. */
export const exportItems = (ctx: CommandContext): MenuItem[] => {
  const { exportAs, print } = ctx.ui.actions;
  return groups([commandItem("file.export", ctx, { disabledIf: !exportAs }), commandItem("file.print", ctx, { disabledIf: !print })]);
};

/** Export: the dialog that shows what the file will hold, one press away. */
export function ExportButton({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const ctx = useMemo(() => ({ session, ui }), [session, ui]);
  return (
    <button
      type="button"
      className="ks-btn ks-text-btn ks-title-export"
      aria-label="Export"
      aria-haspopup="dialog"
      data-tip="Save the deck as a file"
      disabled={!ui.actions.exportAs}
      onClick={() => void runCommand("file.export", ctx)}
    >
      <Icon name="share" size={15} />
      <span className="ks-title-word">Export</span>
    </button>
  );
}
