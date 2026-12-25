import { type JSX, useMemo } from "react";

import { EXPORTS } from "../menus/bar-menus.ts";
import { commandItem, groups } from "../menus/build.ts";
import type { CommandContext } from "../commands/index.ts";
import type { MenuItem } from "../ui/Menu.tsx";
import { DropMenu } from "../menus/DropMenu.tsx";
import { useDropdown } from "../menus/useDropdown.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";

/** The files a deck can be saved as, and the printer. */
export const exportItems = (ctx: CommandContext): MenuItem[] => {
  const { exportAs, print } = ctx.ui.actions;
  return groups(
    EXPORTS.map((format) => commandItem(`file.export-${format}`, ctx, { disabledIf: !exportAs })),
    [commandItem("file.print", ctx, { disabledIf: !print })],
  );
};

/** Export: the same files as File, Download, one press away. */
export function ExportButton({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const dd = useDropdown();
  const ctx = useMemo(() => ({ session, ui }), [session, ui]);
  return (
    <>
      <button type="button" className="ks-btn ks-text-btn ks-title-export" aria-label="Export" data-tip="Save the deck as a file" data-ks-keep-focus="" {...dd.trigger}>
        <Icon name="share" size={15} />
        <span className="ks-title-word">Export</span>
      </button>
      <DropMenu dd={dd} ui={ui} label="Export" items={() => exportItems(ctx)} />
    </>
  );
}
