import type { JSX } from "react";

import { useUiValue } from "../chrome/useUiValue.ts";
import type { EditorUi } from "../ui-state.ts";
import "./see-as.css";

/** A quiet word beside findings about contrast: the slide without its colours, where weak contrast is plain to see, and back again. */
export function SeeAsLink({ ui }: { ui: EditorUi }): JSX.Element {
  const on = useUiValue(ui, (state) => state.seeAs === "greyscale");
  return (
    <button
      type="button"
      className="ks-btn ks-see-link"
      aria-pressed={on}
      onClick={() => {
        ui.setView("edit");
        ui.setSeeAs(on ? null : "greyscale");
      }}
    >
      See it in greyscale
    </button>
  );
}
