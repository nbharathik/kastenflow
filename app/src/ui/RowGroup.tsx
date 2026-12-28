// A group of rows under its header: the mark, the name, how many, and its
// buttons, which are always there. The header sticks to the top while its rows scroll by,
// and folds them. The arrows reach a folded header; from a row ← goes to it.
// Which groups are folded is the view's to keep (`rows` and `onFold` in
// useListKeys); on its own, `folded` and `onFold` say it here.

import "./rows.css";

import { memo, useRef, useSyncExternalStore, type ReactNode } from "react";

import { useFoldGlide } from "../lib/fold-glide";
import { IconButton } from "./Button";
import { Icon } from "./Icon";
import { useRowList } from "./RowList";
import { tipIfCut, useRowStops } from "./Row";

export interface RowGroupProps {
  /** The header's id, as in the list's groups. */
  id: string;
  name: string;
  mark?: ReactNode;
  /** How many rows it has; a list with keys counts them itself. */
  count?: number;
  /** Makes a new row in this group; the same function on every draw. */
  onNew?: (id: string) => void;
  /** What "+" makes, for its tooltip: "New task". */
  newLabel?: string;
  /** More small buttons, after "+". */
  actions?: ReactNode;
  folded?: boolean;
  onFold?: (id: string, folded: boolean) => void;
  children?: ReactNode;
}

const nothing = () => () => {};

export const RowGroup = memo(function RowGroup({ id, name, mark, count, onNew, newLabel = "New", actions, folded, onFold, children }: RowGroupProps) {
  const list = useRowList();
  const keys = list?.keys;
  const read = () => {
    if (!keys) return -1;
    const lane = keys.drawn.lanes[keys.drawn.heads.get(id) ?? -1];
    // Its place, its count, folded, current: one number for each different drawing.
    return ((keys.drawn.at.get(id) ?? 0) * 1e6 + (lane?.items.length ?? 0)) * 4 + (lane?.folded ? 2 : 0) + (keys.state.current === id ? 1 : 0);
  };
  const flags = useSyncExternalStore(keys ? keys.subscribe : nothing, read, read);
  const lane = keys?.drawn.lanes[keys.drawn.heads.get(id) ?? -1];
  const shut = lane ? lane.folded : folded === true;
  // A header that stuck to the top stays there when its rows go. The rows under it slide by the list (RowList.tsx).
  const box = useRef<HTMLDivElement>(null);
  useFoldGlide(box, !shut, keys ? { only: "hold" } : {});
  const many = count ?? lane?.items.length;
  const current = keys !== undefined && (flags & 1) === 1;
  const buttons = useRowStops(keys !== undefined, current);
  const cell = keys ? "gridcell" : undefined;
  const canFold = keys ? keys.options.onFold !== undefined : onFold !== undefined;
  const face = (
    <>
      {mark !== undefined && <span className="ui-row-mark">{mark}</span>}
      <span className="ui-row-title" data-cuts="">
        {name}
      </span>
      {many !== undefined && <span className="ui-group-count">{many.toLocaleString()}</span>}
      {canFold && <Icon name="chevron" className="ui-group-chevron size-3.5" />}
    </>
  );
  return (
    <div role={keys ? "rowgroup" : "group"} ref={box} aria-label={name} className="ui-group">
      <div
        id={keys?.domId(id)}
        data-row={id}
        data-flip={id}
        data-sticky=""
        role={keys ? "row" : undefined}
        aria-rowindex={keys ? (keys.drawn.at.get(id) ?? 0) + 1 : undefined}
        data-current={current ? "" : undefined}
        data-folded={shut ? "" : undefined}
        className="ui-group-head"
        onPointerEnter={tipIfCut}
      >
        <span role={cell} className="ui-group-main">
          {canFold ? (
            <button type="button" tabIndex={keys ? -1 : undefined} aria-expanded={!shut} className="ui-group-fold" onClick={() => (keys ? keys.fold(id) : onFold?.(id, !shut))}>
              {face}
            </button>
          ) : (
            <span className="ui-group-fold">{face}</span>
          )}
        </span>
        {(onNew || actions) && (
          <span ref={buttons} role={cell} className="ui-row-actions">
            {onNew && <IconButton icon="plus" size="sm" label={`${newLabel} in ${name}`} title={newLabel} onClick={() => onNew(id)} />}
            {actions}
          </span>
        )}
      </div>
      {!shut && children}
    </div>
  );
});
