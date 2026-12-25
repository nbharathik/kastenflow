// The board's keys and gestures in one list, from ?, the More menu or the
// board's menu. Escape closes it, here or on the board (useBoardKeys).

import { useEffect, useRef } from "react";

import { IconButton } from "../../../../ui/Button";
import { BOARD_KEYS } from "../../../shortcuts/board-keys";

export function BoardHelp({ onClose }: { onClose(): void }) {
  const root = useRef<HTMLDivElement>(null);
  // Focus comes here on opening, so a screen reader reads the list.
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={root} tabIndex={-1} className="kasten-board-help kasten-board-layer" role="dialog" aria-label="Board keys" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <header>
        <h2>Board keys</h2>
        <IconButton icon="close" label="Close the board keys" size="sm" onClick={onClose} />
      </header>
      {BOARD_KEYS.map((group) => (
        <section key={group.title} aria-label={group.title}>
          <h3>{group.title}</h3>
          <dl>
            {group.rows.map(([keys, what]) => (
              <div key={keys}>
                <dt>{keys}</dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
