import { memo } from "react";

import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { Marked } from "./Marked";
import type { PaletteRow } from "./types";

/** One row: its icon, name, details, a fact and its key. The list hears the mouse for all of them. */
export const PaletteItem = memo(function PaletteItem({ row, index, id, chosen }: { row: PaletteRow; index: number; id: string; chosen: boolean }) {
  return (
    <div role="option" id={id} data-index={index} data-ahead={row.path} aria-selected={chosen} title={row.title ?? (row.detail ? `${row.label}\n${row.detail}` : row.label)} className="kasten-palette-item">
      <span className="kasten-palette-item-icon" aria-hidden="true">
        <IconOrEmoji icon={row.icon} />
      </span>
      <span className="kasten-palette-item-name">
        <Marked text={row.label} marks={row.marks} />
      </span>{" "}
      <span className="kasten-palette-item-detail">
        <Marked text={row.detail ?? ""} marks={row.detailMarks} />
      </span>{" "}
      {row.fact && <span className="kasten-palette-item-fact">{row.fact}</span>}
      {row.hint && <kbd>{row.hint}</kbd>}
      <span className="kasten-palette-item-enter" aria-hidden="true">
        Enter
      </span>
    </div>
  );
});
