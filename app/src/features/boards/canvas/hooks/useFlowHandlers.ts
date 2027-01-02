// What pointer gestures do on the board. A click picks what it lands on, and
// only that: one of several picked things is then picked alone. With Shift it
// joins or leaves the selection; Ctrl or the middle button open a card in a
// tab, Alt in a split. A double-click edits in place: a card expands with its note ready to
// type in, a sticky, section or link takes its text, a nested board opens.

import { useStoreApi, type Connection, type FinalConnectionState, type OnConnectEnd, type ReactFlowProps } from "@xyflow/react";
import { useMemo, type MouseEvent as ReactMouseEvent } from "react";

import { REST_MS } from "../../../../lib/motion";
import type { BoardSide } from "../../../../lib/vault/types";
import { howFrom } from "../../../workspace/store";
import type { FlowEdge, FlowNode } from "../model/flow";
import type { BoardController } from "../state/controller";
import { connect, setCardSize } from "../state/gestures";
import { openFile } from "../state/making";
import { edgesChanged, select, type MenuTarget } from "../state/store";
import { setTool } from "../state/tools";

/** Clicks inside these belong to what is there (buttons, fields, the note editor). */
const OWN_CLICKS = ".nodrag, button, a, input, textarea, [contenteditable='true']";
const ownClick = (event: { target: EventTarget | null }) => Boolean((event.target as Element | null)?.closest?.(OWN_CLICKS));

const SIDES = new Set(["top", "right", "bottom", "left"]);
const sideOf = (id: string | null | undefined) => (id && SIDES.has(id) ? (id as BoardSide) : undefined);

/** One connection made with the connector tool, and it hands back the pointer. */
function leaveConnector(board: BoardController): void {
  if (board.store.getState().tool === "connect") setTool(board, "select");
}

/** Opens a card's note (or a board) when the click asks for it: a plain one does not. */
export function openFromClick(board: BoardController, node: FlowNode, event: ReactMouseEvent): void {
  const file = node.data.node.file;
  if (!file || node.data.node.missing) return;
  const how = howFrom(event);
  if (how === "here" || how === "stack") return;
  if (node.type === "card" || node.type === "board" || node.type === "diagram") openFile(board, file, how);
}

export function useFlowHandlers(board: BoardController): Partial<ReactFlowProps<FlowNode, FlowEdge>> {
  const flowStore = useStoreApi<FlowNode, FlowEdge>();
  return useMemo(() => {
    let rest: ReturnType<typeof setTimeout> | undefined;
    const openMenu = (event: ReactMouseEvent | MouseEvent, target: MenuTarget) => {
      event.preventDefault();
      board.store.setState({ menu: { x: event.clientX, y: event.clientY, target } });
    };
    return {
      onNodesChange: (changes) => board.nodesChanged(changes),
      onEdgesChange: (changes) => edgesChanged(board.store, changes),
      onNodeDragStart: (_, __, nodes) => board.dragStart(nodes.map((n) => n.id)),
      onNodeDragStop: () => board.dragStop(),
      onSelectionDragStart: (_, nodes) => board.dragStart(nodes.map((n) => n.id)),
      onSelectionDragStop: () => board.dragStop(),
      // Grabbing any selected node moves the whole selection; no extra
      // rectangle over a box selection. React Flow puts its own up right after
      // this, so it is taken away once that is done.
      onSelectionEnd: () => queueMicrotask(() => flowStore.setState({ nodesSelectionActive: false })),
      // What the pointer rests on has dots at its sides to draw a line from. With the connector in hand they come at once.
      onNodeMouseEnter: (_, node) => {
        clearTimeout(rest);
        const here = () => board.store.setState({ hovered: node.id });
        if (board.store.getState().tool === "connect") here();
        else rest = setTimeout(here, REST_MS);
      },
      onNodeMouseLeave: () => {
        clearTimeout(rest);
        if (board.store.getState().hovered !== null) board.store.setState({ hovered: null });
      },
      onConnectStart: (_, { nodeId }) => board.store.setState({ linking: nodeId }),
      onConnect: (c: Connection) => {
        connect(board, c.source, c.target, sideOf(c.sourceHandle), sideOf(c.targetHandle));
        leaveConnector(board);
      },
      // Letting go over a node's body, not a handle, still connects to it.
      onConnectEnd: ((event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
        board.store.setState({ linking: null });
        if (state.isValid || !state.fromNode) return;
        const point = "changedTouches" in event ? event.changedTouches[0] : event;
        const under = point && document.elementFromPoint(point.clientX, point.clientY)?.closest<HTMLElement>(".react-flow__node");
        const to = under?.dataset.id;
        if (to && to !== state.fromNode.id) {
          connect(board, state.fromNode.id, to, sideOf(state.fromHandle?.id));
          leaveConnector(board);
        }
      }) as OnConnectEnd,
      onNodeClick: (event, node) => {
        if (board.store.getState().tool !== "select" || event.shiftKey || event.detail > 1) return;
        const inText = Boolean((event.target as Element).closest?.(".kasten-card-page"));
        if (ownClick(event) && !inText) return;
        if (howFrom(event) !== "here" && !inText) return openFromClick(board, node, event);
        // React Flow leaves a selection alone when the click is on part of it.
        const { nodes, edges } = board.store.getState();
        if (nodes.some((n) => n.selected !== (n.id === node.id) && (n.selected || n.id === node.id)) || edges.some((e) => e.selected)) select(board.store, [node.id]);
      },
      onNodeDoubleClick: (event, node) => {
        if (ownClick(event)) return;
        const data = node.data.node;
        if (node.type === "card" && !data.missing && data.file) {
          if (data.size !== "expanded") setCardSize(board, [node.id], "expanded");
          board.store.setState({ focusCard: { id: node.id, at: "end" } });
        } else if (node.type === "board" && data.file && !data.missing) board.deps.enter(data.file);
        // A diagram is edited over the board, where it is; a PDF is read beside it.
        else if ((node.type === "diagram" || node.type === "file") && data.file && !data.missing) openFile(board, data.file, "here");
        else if (node.type === "sticky" || node.type === "shape" || node.type === "section" || node.type === "link") board.store.setState({ editing: node.id });
      },
      onEdgeDoubleClick: (_, edge) => board.store.setState({ editing: edge.id }),
      onNodeContextMenu: (event, node) => {
        const selected = board.store.getState().nodes.filter((n) => n.selected).map((n) => n.id);
        const ids = selected.includes(node.id) ? selected : [node.id];
        if (!selected.includes(node.id)) select(board.store, ids);
        openMenu(event, { kind: "nodes", ids });
      },
      onSelectionContextMenu: (event, nodes) => openMenu(event, { kind: "nodes", ids: nodes.map((n) => n.id) }),
      onEdgeContextMenu: (event, edge) => {
        select(board.store, [], [edge.id]);
        openMenu(event, { kind: "edge", id: edge.id });
      },
      onPaneContextMenu: (event) => {
        const { transform } = flowStore.getState();
        const box = flowStore.getState().domNode?.getBoundingClientRect();
        const at = { x: (event.clientX - (box?.left ?? 0) - transform[0]) / transform[2], y: (event.clientY - (box?.top ?? 0) - transform[1]) / transform[2] };
        openMenu(event, { kind: "pane", at });
      },
      onPaneClick: () => board.store.setState({ menu: null, editing: null }),
      onMoveStart: () => board.store.setState({ viewMoving: true, menu: null }),
    };
  }, [board, flowStore]);
}
