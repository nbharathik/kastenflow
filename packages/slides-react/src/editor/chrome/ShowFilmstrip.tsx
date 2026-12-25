import type { JSX } from "react";

import { editorOf, focusHome } from "../focus/home.ts";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";
import "./show-filmstrip.css";

/** The slim edge a filmstrip leaves when it made way in a narrow window: a press brings the slides back. */
export function ShowFilmstrip({ ui }: { ui: EditorUi }): JSX.Element {
  // The edge goes as the slides come: the slide has the keys then, not the page.
  const show = (from: HTMLElement) => {
    focusHome(editorOf(from));
    ui.toggleFilmstrip();
  };
  return (
    <button type="button" className="ks-btn ks-show-filmstrip" aria-label="Show the slides" data-tip="Show the slides" onClick={(event) => show(event.currentTarget)}>
      <Icon name="chevron-right" size={14} />
    </button>
  );
}
