import type { Deck } from "@kasten-slides/wasm";
import type { JSX } from "react";

import { TextField } from "../panels/format/controls.tsx";
import type { FooterChange } from "../session/page-aids.ts";
import type { EditorSession } from "../session/session.ts";
import { TextButton } from "../ui/Button.tsx";
import { Toggle } from "../ui/Fields.tsx";
import type { EditorUi } from "../ui-state.ts";
import { changeLook } from "./theme-edit.ts";

/** The words along the bottom of every slide and its number. The date, and the footer of one slide, are in the dialog of their own. */
export function ThemeFooter({ session, ui, deck }: { session: EditorSession; ui: EditorUi; deck: Deck }): JSX.Element {
  const { headerFooter, slideNumbers } = deck.present;
  const set = (change: FooterChange) => changeLook(session, ["set_header_footer", change]);
  return (
    <div className="ks-dg-form">
      <TextField label="Footer text" placeholder="Words along the bottom of the slide" value={headerFooter?.footer ?? ""} onCommit={(footer) => set({ footer })} />
      <Toggle label="Leave off the title slide" on={Boolean(headerFooter?.hideOnTitle)} onChange={(hideOnTitle) => set({ hideOnTitle })} />
      <Toggle label="Show the slide number" on={slideNumbers} onChange={(on) => set({ slideNumbers: on })} />
      <div className="ks-dg-row">
        <TextButton onClick={() => ui.openDialog("header-footer")}>Date, or one slide only…</TextButton>
      </div>
    </div>
  );
}
