import { type JSX, useEffect, useRef } from "react";

import { ShapePreview } from "../menus/previews.tsx";
import { Icon } from "../ui/Icon.tsx";
import { type Anchor, Popover } from "../ui/Popover.tsx";
import type { SlashItem } from "./model.ts";
import "./slash.css";

interface SlashListProps {
  rows: readonly SlashItem[];
  /** Under the headings of their groups; what was looked for stands in one list, best first. */
  grouped: boolean;
  at: number;
  anchor: Anchor;
  onAt(row: number): void;
  onPick(item: SlashItem): void;
  onClose(): void;
}

/** The rows under the caret. The keys stay in the text: the row that Enter would take is said aloud. */
export function SlashList({ rows, grouped, at, anchor, onAt, onPick, onClose }: SlashListProps): JSX.Element {
  const list = useRef<HTMLDivElement>(null);
  const current = rows[at];
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [current?.id]);
  return (
    <Popover anchor={anchor} onClose={onClose} keepFocus label="Add to the slide" className="ks-slash">
      <div ref={list} className="ks-slash-list" role="listbox" aria-label="Add to the slide">
        {rows.map((item, row) => (
          <div key={item.id} role="presentation">
            {grouped && item.group !== rows[row - 1]?.group ? (
              <div className="ks-slash-head" role="presentation">
                {item.group}
              </div>
            ) : null}
            <div role="option" aria-selected={row === at} className={`ks-slash-row${row === at ? " is-active" : ""}`} onPointerMove={() => row !== at && onAt(row)} onClick={() => onPick(item)}>
              <span className="ks-slash-icon">{item.shape ? <ShapePreview preset={item.shape} size={16} /> : item.icon ? <Icon name={item.icon} size={16} /> : null}</span>
              <span className="ks-slash-label">{item.label}</span>
            </div>
          </div>
        ))}
      </div>
      <div className="ks-slash-said" role="status">
        {current?.label}
      </div>
    </Popover>
  );
}
