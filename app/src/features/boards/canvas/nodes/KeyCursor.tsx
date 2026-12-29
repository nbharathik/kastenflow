// Where the keys are on the board: the focus ring round the thing they
// chose, the line of a connection being made with them, and the thing's name
// for screen readers. The board keeps the focus and points at the name
// (aria-activedescendant), so 500 things need no focus of their own and one
// that is not drawn can be named too.

import { useStore, ViewportPortal } from "@xyflow/react";
import { useMemo } from "react";

import { Kbd } from "../../../../ui/Kbd";
import { usePrefs } from "../../../workspace/prefs";
import { useBoard, useBoardState } from "../context";
import { describeNode, nameOf } from "../model/describe";
import { bottom, centre, right, type Rect } from "../model/geometry";
import { cursorOf } from "../state/by-keys";

const zoomOf = (s: { transform: [number, number, number] }) => s.transform[2];

/** The rectangle of a thing as it is drawn, also while it is dragged. */
function useRect(id: string | null): Rect | null {
  const node = useBoardState((s) => (id ? s.nodes.find((n) => n.id === id && !n.hidden) : undefined));
  return useMemo(() => (node ? { ...node.position, width: node.width ?? 0, height: node.height ?? 0 } : null), [node]);
}

/** From the edge of one thing to the edge of the other, along the line between their middles. */
function between(a: Rect, b: Rect): string {
  const [from, to] = [centre(a), centre(b)];
  const edge = (r: Rect, at: typeof from, other: typeof from) => {
    const dx = other.x - at.x;
    const dy = other.y - at.y;
    const share = Math.min(dx ? (right(r) - r.x) / 2 / Math.abs(dx) : Infinity, dy ? (bottom(r) - r.y) / 2 / Math.abs(dy) : Infinity, 0.5);
    return `${at.x + dx * share} ${at.y + dy * share}`;
  };
  return `M ${edge(a, from, to)} L ${edge(b, to, from)}`;
}

function Ring({ box, zoom }: { box: Rect; zoom: number }) {
  return <div className="kasten-key-ring" style={{ transform: `translate(${box.x}px, ${box.y}px)`, width: box.width, height: box.height, outlineWidth: 2 / zoom, outlineOffset: 3 / zoom }} />;
}

export function KeyCursor() {
  const board = useBoard();
  const zoom = useStore(zoomOf);
  const link = useBoardState((s) => s.link);
  const at = useBoardState((s) => (s.byKeys && !s.editing && !s.focusCard ? (s.link?.to ?? s.cursor) : null));
  const box = useRect(at);
  const from = useRect(link?.from ?? null);
  const start = link && board.node(link.from);
  return (
    <>
      <ViewportPortal>
        {link?.to && from && box && (
          <svg className="kasten-key-link" aria-hidden="true">
            <path d={between(from, box)} strokeWidth={2 / zoom} strokeDasharray={`${6 / zoom} ${5 / zoom}`} />
          </svg>
        )}
        {box && <Ring box={box} zoom={zoom} />}
      </ViewportPortal>
      {start && (
        <p className="kasten-key-hint" aria-hidden="true">
          <span className="kasten-key-hint-name">Connect {nameOf(start)}</span>
          <span>
            <Kbd keys="←" /> <Kbd keys="→" /> choose
          </span>
          <span>
            <Kbd keys="Enter" /> connect
          </span>
          <span>
            <Kbd keys="Escape" /> give up
          </span>
        </p>
      )}
    </>
  );
}

/** The thing the keys are on, or the end of a connection that they chose. */
const pointed = (s: Parameters<typeof cursorOf>[0]) => s.link?.to ?? cursorOf(s);

/** What the board says of itself: which name in `CursorName` is the thing the keys are on. */
export function useCursorProps(id: string): { "aria-activedescendant"?: string; "aria-describedby": string; "data-chosen"?: true } {
  const at = useBoardState((s) => (s.moving ? null : pointed(s)));
  return { "aria-describedby": `${id}-help`, ...(at ? { "aria-activedescendant": `${id}-${at}`, "data-chosen": true as const } : {}) };
}

/** The name itself, read by screen readers only. */
export function CursorName({ id }: { id: string }) {
  const at = useBoardState((s) => (s.moving ? null : pointed(s)));
  const doc = useBoardState((s) => s.doc);
  const letters = usePrefs((s) => s.singleKeys);
  const node = at ? doc.nodes.find((n) => n.id === at) : undefined;
  return (
    <div className="sr-only">
      <p id={`${id}-help`}>Tab and the arrows choose a thing, Enter writes in it, Alt F10 goes to its bar{letters ? ", the question mark shows all keys" : ""}.</p>
      {node && <div key={node.id} id={`${id}-${node.id}`} role="img" aria-label={describeNode(node, doc.nodes, doc.edges)} />}
    </div>
  );
}
