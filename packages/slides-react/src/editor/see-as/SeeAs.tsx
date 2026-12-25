import { type JSX, type RefObject, useId, useLayoutEffect } from "react";

import type { EditorUi } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
import { type SeeAsLook, lookOf, seeAs, useSeenAs } from "./see-as.ts";
import "./see-as.css";

/** The filter's nine numbers as the twenty of an SVG colour matrix: nothing is added, and see-through stays as it is. */
const values = (m: readonly number[]): string => [0, 3, 6].map((row) => `${m[row]} ${m[row + 1]} ${m[row + 2]} 0 0`).join(" ") + " 0 0 0 1 0";

function Filter({ id, look }: { id: string; look: SeeAsLook }): JSX.Element {
  const pale = look.pale ?? 0;
  const channel = { type: "linear", slope: 1 - pale, intercept: pale } as const;
  return (
    <svg className="ks-see-as-filter" aria-hidden="true">
      <filter id={id} colorInterpolationFilters={look.matrix ? "linearRGB" : "sRGB"} x="0" y="0" width="1" height="1">
        {look.matrix ? (
          <feColorMatrix type="matrix" values={values(look.matrix)} />
        ) : (
          <feComponentTransfer>
            <feFuncR {...channel} />
            <feFuncG {...channel} />
            <feFuncB {...channel} />
          </feComponentTransfer>
        )}
      </filter>
    </svg>
  );
}

/**
 * The look laid over the slide on the stage (`slide` is what it is laid on: the drawing, not the handles over it), and the chip that says
 * which it is and ends it, so that nobody takes it for the slide's own colours.
 */
export function SeeAs({ ui, slide, slideWidth }: { ui: EditorUi; slide: RefObject<HTMLElement | null>; slideWidth: number }): JSX.Element {
  const look = lookOf(useSeenAs(ui));
  const id = `ks-see-as-${useId().replace(/[^\w-]/g, "")}`;
  const filtered = look !== null && (look.matrix !== undefined || look.pale !== undefined);
  useLayoutEffect(() => {
    const node = slide.current;
    if (!node || !filtered) return;
    node.style.filter = `url(#${id})`;
    return () => {
      node.style.filter = "";
    };
  }, [slide, filtered, id, look]);
  return (
    <div className="ks-see-as">
      {filtered && look ? <Filter id={id} look={look} /> : null}
      <div className={look ? "ks-see-as-chip" : undefined} onPointerDown={(event) => event.stopPropagation()}>
        {/* Always there, so that a change of its words is read aloud. */}
        <span role="status">{look?.says ?? ""}</span>
        {look ? <IconButton icon="x" label="See the slide as it is" onClick={() => seeAs(ui, null, slideWidth)} /> : null}
      </div>
    </div>
  );
}
