// The small bar over a selection: a colour dot and the few actions that fit
// what is selected (selection-actions.ts), the rest in "More". It keeps its
// size at every zoom, steps aside while things move or are written in, and
// fades in when it comes back. The colours show only when the dot is pressed.

import { NodeToolbar, Position, useStore, type ReactFlowState } from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { shallow } from "zustand/shallow";

import type { BoardNode } from "../../../../lib/vault/types";
import { useBoard, useBoardState } from "../context";
import { makeNotes } from "../state/convert";
import { removeFromBoard, setCardSize, setColor, toggleFold, wrapInSection } from "../state/gestures";
import { openBeside, openFile } from "../state/making";
import { ColorDot } from "./ColorDot";
import { closeOnEscape, focusBoard, focusFirst, handBack, inBar, moveAlong, useDismiss } from "./dismiss";
import { FloatingPanel } from "./FloatingPanel";
import { ToolIcon, type ToolIconName } from "./icons";
import { LayoutMenu } from "./LayoutMenu";
import { barActions, isNoteCard } from "./selection-actions";

const SIZES = [
  ["title", "Title only"],
  [null, "Title and first lines"],
  ["expanded", "Whole note"],
] as const;

/** The value every node shares, or null when they differ. */
function shared<T>(nodes: BoardNode[], pick: (n: BoardNode) => T): T | null {
  const first = nodes[0] ? pick(nodes[0]) : null;
  return nodes.every((n) => pick(n) === first) ? first : null;
}

/** The ids of the shown, selected nodes, joined: one string, so a store tick
 * that changes no selection gives the same value and nothing draws again. */
function selectedKey(nodes: readonly { id: string; selected?: boolean; hidden?: boolean }[]): string {
  const ids: string[] = [];
  for (const n of nodes) if (n.selected && !n.hidden) ids.push(n.id);
  return ids.join(" ");
}

/** What the bar needs above or below the selection, and its own height. */
const ROOM = 52;
const BAR = 34;

/** Where the bar goes: above the selection, below it when there is no room above, and inside the view's top when what is selected fills the view. */
function useBarPlace(ids: readonly string[]): { below: boolean; offset: number } {
  return useStore(
    useCallback(
      (s: ReactFlowState) => {
        let top = Infinity;
        let bottom = -Infinity;
        for (const id of ids) {
          const node = s.nodeLookup.get(id);
          if (!node) continue;
          const { y } = node.internals.positionAbsolute;
          top = Math.min(top, y);
          bottom = Math.max(bottom, y + (node.measured.height ?? node.height ?? 0));
        }
        const at = (y: number) => y * s.transform[2] + s.transform[1];
        if (at(top) >= ROOM) return { below: false, offset: 10 };
        if (!s.height || at(bottom) <= s.height - ROOM) return { below: true, offset: 10 };
        return { below: false, offset: Math.round(at(top)) - BAR - 10 };
      },
      [ids],
    ),
    shallow,
  );
}

interface BarButtonProps {
  icon: ToolIconName;
  label: string;
  title?: string;
  /** Opens a panel, and whether it is open. */
  expanded?: boolean;
  /** The icon is turned a quarter (a folded section). */
  turned?: boolean;
  onClick: (event: ReactMouseEvent<HTMLButtonElement>) => void;
}

function BarButton({ icon, label, title, expanded, turned, onClick }: BarButtonProps) {
  return (
    <button type="button" aria-label={label} title={title ?? label} aria-expanded={expanded} aria-haspopup={expanded === undefined ? undefined : "menu"} onClick={onClick}>
      <ToolIcon name={icon} className={`size-4${turned ? " -rotate-90" : ""}`} />
    </button>
  );
}

interface WithPanelProps {
  open: boolean;
  close: () => void;
  side: "above" | "below";
  button: ReactNode;
  /** The panel's own class, name and role, when it is itself the menu. */
  className?: string;
  role?: string;
  label?: string;
  children: ReactNode;
}

/** A button with a small panel beside it, closed by a press elsewhere or Escape. */
function WithPanel({ open, close, side, button, className, role, label, children }: WithPanelProps) {
  const root = useRef<HTMLSpanElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useDismiss(open, root, close, panel);
  // Its first button has the focus as it opens, so the keys work in it at once.
  useEffect(() => {
    if (open) focusFirst(panel.current);
  }, [open]);
  const leave = () => {
    close();
    root.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };
  return (
    <span ref={root} className="relative inline-flex" onKeyDown={closeOnEscape(open, leave)}>
      {button}
      {open && (
        <FloatingPanel anchor={root} side={side} panel={panel} className={className} role={role} aria-label={label} onKeyDown={moveAlong}>
          {children}
        </FloatingPanel>
      )}
    </span>
  );
}

export function SelectionBar() {
  const board = useBoard();
  // While something moves the bar is away: the list is not read at every drag tick.
  const key = useBoardState((s) => (s.moving ? "" : selectedKey(s.nodes)));
  const busy = useBoardState((s) => s.moving || s.menu !== null || s.editing !== null);
  const doc = useBoardState((s) => s.doc);
  const bar = useRef<HTMLDivElement>(null);
  const hold = useCallback((el: HTMLDivElement | null) => {
    bar.current = el;
    const back = handBack(el);
    return () => {
      back?.();
      bar.current = null;
    };
  }, []);
  const [panel, setPanel] = useState<"size" | "align" | null>(null);
  const ids = useMemo(() => (key ? key.split(" ") : []), [key]);
  const byId = useMemo(() => new Map(doc.nodes.map((n) => [n.id, n])), [doc]);
  const { below, offset } = useBarPlace(ids);
  const close = useCallback(() => setPanel(null), []);
  /** A choice in a panel closes it and hands the keys back to the board. */
  const choose = useCallback(() => {
    focusBoard(bar.current);
    setPanel(null);
  }, []);
  /** What takes the bar away hands the keys back first. */
  const last = (action: () => unknown) => () => {
    focusBoard(bar.current);
    void action();
  };
  if (!key || busy) return null;
  const nodes = ids.map((id) => byId.get(id)).filter((n): n is BoardNode => Boolean(n));
  const actions = barActions(nodes);
  if (actions.length === 0) return null;
  const cards = nodes.filter(isNoteCard);
  const size = shared(cards, (n) => n.size ?? null);
  const colours = new Set(nodes.map((n) => n.color ?? ""));
  const side = below || offset < 10 ? "below" : "above";
  const section = nodes.length === 1 && nodes[0]!.kind === "group" ? nodes[0]! : null;
  const toggle = (which: "size" | "align") => setPanel((now) => (now === which ? null : which));

  const render = (action: (typeof actions)[number]): ReactNode => {
    switch (action) {
      case "colour":
        return <ColorDot key={action} value={colours.size === 1 ? ([...colours][0] || null) : null} mixed={colours.size > 1} placement={side} onPick={(color) => setColor(board, ids, color)} />;
      case "size":
        return (
          <WithPanel
            key={action}
            open={panel === "size"}
            close={close}
            side={side}
            className="kasten-mini-menu"
            role="menu"
            label="Card size"
            button={<BarButton icon="size" label="Card size" title="How much of the note shows (E)" expanded={panel === "size"} onClick={() => toggle("size")} />}
          >
            {SIZES.map(([value, label]) => (
              <button
                key={label}
                type="button"
                role="menuitemradio"
                aria-checked={size === value}
                className="kasten-board-menu-item"
                onClick={() => {
                  setCardSize(board, cards.map((c) => c.id), value);
                  choose();
                }}
              >
                {label}
              </button>
            ))}
          </WithPanel>
        );
      case "open":
        return cards.length === 1 ? (
          <BarButton key={action} icon="peek-side" label="Open beside the board" title="Open beside the board (Space)" onClick={() => openBeside(board, cards[0]!.file!)} />
        ) : (
          <BarButton key={action} icon="stack" label="Open in the side stack" title="Open in the side stack (Enter)" onClick={() => [...cards].reverse().forEach((c) => openFile(board, c.file!, "stack"))} />
        );
      case "fold":
        return <BarButton key={action} icon="fold" label={section?.collapsed ? "Unfold section" : "Fold section"} turned={Boolean(section?.collapsed)} onClick={() => toggleFold(board, section!.id)} />;
      case "ungroup":
        return <BarButton key={action} icon="section" label="Ungroup section" title="Take the section away; what is inside stays" onClick={last(() => removeFromBoard(board, [section!.id]))} />;
      case "align":
        return (
          <WithPanel key={action} open={panel === "align"} close={close} side={side} button={<BarButton icon="layout" label="Align and arrange" expanded={panel === "align"} onClick={() => toggle("align")} />}>
            <LayoutMenu onDone={choose} />
          </WithPanel>
        );
      case "group":
        return <BarButton key={action} icon="wrap" label="Wrap in a section" title="Wrap in a section (G)" onClick={last(() => wrapInSection(board, ids))} />;
      case "note":
        return <BarButton key={action} icon="card" label={nodes.length > 1 ? "Turn into notes" : "Turn into a note"} title={nodes.length > 1 ? "Turn the stickies into notes (N)" : "Turn into a note (N)"} onClick={last(() => makeNotes(board, ids))} />;
      case "remove":
        return <BarButton key={action} icon="remove" label="Remove from board" title="Remove from board (Delete). Notes stay in the vault." onClick={last(() => removeFromBoard(board, ids))} />;
      case "more":
        return (
          <BarButton
            key={action}
            icon="more"
            label="More"
            title="More (right-click)"
            onClick={(event) => {
              const box = event.currentTarget.getBoundingClientRect();
              board.store.setState({ menu: { x: box.left, y: box.bottom + 6, target: { kind: "nodes", ids } } });
            }}
          />
        );
    }
  };

  return (
    <NodeToolbar nodeId={ids} isVisible position={below ? Position.Bottom : Position.Top} offset={offset}>
      <div ref={hold} className="kasten-toolbar kasten-selbar nodrag nopan" role="toolbar" aria-label="Selection" onKeyDown={inBar} data-kind={section ? "section" : nodes.length > 1 ? "several" : cards.length ? "card" : "item"}>
        {actions.map(render)}
      </div>
    </NodeToolbar>
  );
}
