import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import type { PaletteAction, PaletteRow } from "./types";

/** What else can be done with a row, under its whole name. */
export function ActionList({ row, actions, at, itemId }: { row: PaletteRow; actions: readonly PaletteAction[]; at: number; itemId(index: number): string }) {
  return (
    <div role="group" aria-label={row.label} className="kasten-palette-group">
      <div className="kasten-palette-heading is-whole" aria-hidden="true">
        {row.label}
      </div>
      {actions.map((action, i) => (
        <div key={action.id} role="option" id={itemId(i)} data-index={i} aria-selected={i === at} className="kasten-palette-item">
          <span className="kasten-palette-item-icon" aria-hidden="true">
            <IconOrEmoji icon={action.icon} />
          </span>
          <span className="kasten-palette-item-name">{action.label}</span> <span className="kasten-palette-item-detail" />
          {action.hint && <kbd>{action.hint}</kbd>}
          <span className="kasten-palette-item-enter" aria-hidden="true">
            Enter
          </span>
        </div>
      ))}
    </div>
  );
}
