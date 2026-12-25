import { type CSSProperties, type JSX, useId } from "react";

import { useUiValue } from "../chrome/useUiValue.ts";
import type { EditorUi } from "../ui-state.ts";
import { Icon } from "../ui/Icon.tsx";
import { LOOKS, RED_GREEN_MATRIX, type SeeAs, filterOf } from "./looks.ts";
import "./see-as.css";

/**
 * The look the slide is seen with: what the middle of the editor needs for it (the style sheet lays the filter on the slide alone, so the
 * handles and the bars keep their colours), and the chip that names it and takes it off.
 */
export function useSeeAs(ui: EditorUi): { props: { "data-see-as"?: SeeAs; style?: CSSProperties }; chip: JSX.Element } {
  const look = useUiValue(ui, (state) => (state.view === "edit" ? state.seeAs : null));
  const matrix = `ks-see-${useId().replace(/[^\w-]/g, "")}`;
  const filter = filterOf(look, matrix);
  const shown = LOOKS.find((one) => one.look === look);
  const chip = (
    <>
      {/* It is there before there is anything to say, so that what is said is heard, once. */}
      <span className="ks-see-said" role="status">
        {shown?.said ?? ""}
      </span>
      {look === "red-green" ? (
        <svg className="ks-see-said" aria-hidden="true">
          <filter id={matrix} colorInterpolationFilters="linearRGB">
            <feColorMatrix type="matrix" values={RED_GREEN_MATRIX} />
          </filter>
        </svg>
      ) : null}
      {shown ? (
        <button
          type="button"
          className="ks-btn ks-see-chip"
          aria-label={`${shown.name}: show the slide as it is`}
          onClick={(event) => {
            // The chip goes; the keys go to the slide and not nowhere.
            event.currentTarget.closest(".ks-center")?.querySelector<HTMLElement>(".ks-stage")?.focus({ preventScroll: true });
            ui.setSeeAs(null);
          }}
        >
          {shown.name}
          <Icon name="x" size={14} />
        </button>
      ) : null}
    </>
  );
  return { props: look && filter ? { "data-see-as": look, style: { "--ks-see-as": filter } as CSSProperties } : look ? { "data-see-as": look } : {}, chip };
}
