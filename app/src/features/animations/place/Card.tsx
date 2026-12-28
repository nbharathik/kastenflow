// One animation in a grid of them (a RowList in the gallery layout): its still, its title and a line of facts.

import type { AnimationTheme } from "@kasten-slides/animation";
import { memo, useLayoutEffect, useState, type ReactNode, type RefObject } from "react";

import { tipIfCut, useRowState } from "../../../ui/Row";
import { useRowList } from "../../../ui/RowList";
import { Still } from "./Still";

export interface AnimationCardProps {
  /** The card's id in its list. */
  id: string;
  title: string;
  theme: AnimationTheme;
  path?: string;
  text?: string;
  facts?: string;
  /** Where it is used. */
  used?: string;
  /** Its still is not what the program shows now. */
  stale?: boolean;
  /** It is open beside the list. */
  open?: boolean;
  actions?: ReactNode;
}

export const AnimationCard = memo(function AnimationCard({ id, title, theme, path, text, facts, used, stale, open, actions }: AnimationCardProps) {
  const keys = useRowList()?.keys;
  const { current } = useRowState(id);
  const place = keys?.drawn.at.get(id);
  return (
    <div
      id={keys?.domId(id)}
      data-row={id}
      role="row"
      aria-rowindex={place === undefined ? undefined : place + 1}
      aria-current={open ? "true" : undefined}
      data-current={current ? "" : undefined}
      data-open={open ? "" : undefined}
      className="kasten-animation-tile"
      onPointerEnter={tipIfCut}
    >
      <div role="gridcell" className="min-w-0">
        <Still theme={theme} path={path} text={text} />
        <span className="kasten-animation-tile-line">
          <span className="kasten-animation-tile-title" data-cuts="">
            {title}
          </span>
          {actions && <span className="ui-card-more">{actions}</span>}
        </span>
        {(facts || used) && (
          <span className="kasten-animation-tile-facts" data-cuts="">
            {[facts, used].filter(Boolean).join(" · ")}
          </span>
        )}
        {stale && <span className="kasten-animation-tile-facts">The picture is out of date</span>}
      </div>
    </div>
  );
});

/** How many cards stand side by side in the grid in `box`, as its style lays them out. */
export function useColumns(box: RefObject<HTMLElement | null>, drawn: boolean): number {
  const [columns, setColumns] = useState(1);
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !drawn || typeof ResizeObserver === "undefined") return;
    const look = () => {
      const grid = element.querySelector(".kasten-animation-grid");
      if (grid) setColumns(getComputedStyle(grid).gridTemplateColumns.split(" ").length);
    };
    look();
    const watch = new ResizeObserver(look);
    watch.observe(element);
    return () => watch.disconnect();
  }, [box, drawn]);
  return columns;
}
