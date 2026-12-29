// The right panel beside a whiteboard: its sections, to go to one with a
// click. Opened and closed like a page's panel (the button in the pane's bar,
// Ctrl+.), and as wide as that one.

import "../../panel/panel.css";
import "../../panel/outline/outline.css";

import { useMemo } from "react";

import { useShell } from "../../../lib/store";
import { Icon } from "../../../ui/Icon";
import { PANEL_SHARE, usePanelWidth } from "../../panel/panel-store";
import { ResizeHandle } from "../../panel/ResizeHandle";
import { keyTitle } from "../../shortcuts/store";
import { requestBoardNode } from "../../workspace/place-requests";
import { cssColor } from "./colors";
import { useBoardState } from "./context";
import { sectionsOf } from "./model/board-outline";

const things = (n: number) => (n === 1 ? "1 thing" : `${n} things`);

export default function SectionsPanel({ pane, path }: { pane: string; path: string }) {
  const nodes = useBoardState((s) => s.doc.nodes);
  const chosen = useBoardState((s) => s.nodes.filter((n) => n.selected && n.type === "section").map((n) => n.id).join(" "));
  const { rows, loose } = useMemo(() => sectionsOf(nodes), [nodes]);
  const width = usePanelWidth(pane);
  const picked = new Set(chosen.split(" "));
  return (
    <aside className="kasten-side-panel" style={{ width, maxWidth: `${PANEL_SHARE * 100}%` }} aria-label="Sections of the board">
      <ResizeHandle pane={pane} />
      <div className="kasten-panel-top">
        <h2 className="flex-1 text-13 font-semibold">Sections</h2>
        <button type="button" className="kasten-panel-close" aria-label="Close panel" title={keyTitle("Close panel", "panel")} onClick={() => useShell.getState().togglePanel(pane)}>
          <Icon name="close" className="size-4" />
        </button>
      </div>
      <div className="kasten-panel-body">
        {rows.length === 0 ? (
          <p className="text-13 text-muted">Sections you make on this board are listed here. Pick some things and press G to put one around them.</p>
        ) : (
          <ul className="kasten-outline">
            {rows.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className={`kasten-board-section${row.depth === 0 ? " is-h1" : ""}`}
                  style={{ paddingLeft: 6 + row.depth * 14 }}
                  aria-current={picked.has(row.id) || undefined}
                  aria-label={`${row.label}, ${things(row.count)}`}
                  onClick={() => requestBoardNode(path, row.id)}
                >
                  <i aria-hidden="true" style={{ background: cssColor(row.color) ?? "var(--color-line-strong)" }} />
                  <span>{row.label}</span>
                  <small>{row.count}</small>
                </button>
              </li>
            ))}
          </ul>
        )}
        {rows.length > 0 && loose > 0 && <p className="mt-2 text-12 text-muted">{things(loose)} in no section</p>}
      </div>
    </aside>
  );
}
