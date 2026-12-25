import type { JSX } from "react";

import type { EditorSession } from "../session/session.ts";
import { MenuButton } from "../toolbar/ToolButton.tsx";
import type { EditorUi } from "../ui-state.ts";
import { seeAsItems } from "./items.ts";

/** Beside what the check found about contrast: a look at the slide as others will see it. */
export function SeeAsButton({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  return <MenuButton ui={ui} label="See the slide as others see it" icon="eye" text="See it as…" items={() => seeAsItems({ session, ui })} />;
}
