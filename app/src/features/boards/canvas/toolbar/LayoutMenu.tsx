// The layout helpers, for the selection or, with nothing selected, the
// whole board: align, distribute, tidy into a grid, cluster by tag, and a
// mind map of what is connected.

import { useBoard } from "../context";
import { layout, type LayoutKind } from "../state/gestures";

interface Layout {
  kind: LayoutKind;
  label: string;
  /** What it does, where its name does not say it all. */
  hint?: string;
}

export const LAYOUTS: readonly { title: string; items: readonly Layout[] }[] = [
  {
    title: "Align",
    items: [
      { kind: "left", label: "Left edges" },
      { kind: "centre", label: "Centres" },
      { kind: "right", label: "Right edges" },
      { kind: "top", label: "Tops" },
      { kind: "middle", label: "Middles" },
      { kind: "bottom", label: "Bottoms" },
    ],
  },
  {
    title: "Arrange",
    items: [
      { kind: "horizontal", label: "Distribute across" },
      { kind: "vertical", label: "Distribute down" },
      { kind: "tidy", label: "Tidy into a grid" },
      { kind: "cluster", label: "Cluster by tag" },
      { kind: "mindmap", label: "Mind map", hint: "Lay out what is connected as a tree from the left. Ctrl+Shift+Enter on one selected thing adds a child, Ctrl+Enter a sibling." },
    ],
  },
];

export function LayoutMenu({ onDone }: { onDone?: () => void }) {
  const board = useBoard();
  return (
    <div className="kasten-layout-menu" role="menu" aria-label="Layout">
      {LAYOUTS.map((group) => (
        <div key={group.title}>
          <p className="kasten-board-menu-heading">{group.title}</p>
          <div className="kasten-layout-grid">
            {group.items.map(({ kind, label, hint }) => (
              <button
                key={kind}
                type="button"
                role="menuitem"
                title={hint}
                onClick={() => {
                  onDone?.();
                  layout(board, kind);
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
