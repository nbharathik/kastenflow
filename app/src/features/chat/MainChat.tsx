// The main chat: a column at the side, 320 to 720 wide, opened and closed by
// the button at the top right. Where the window has no room for a column
// beside the page, it stands over the page's right side, as wide, and Esc puts
// it away. The mini chat (MiniChat.tsx) can be open beside it, with a
// conversation of its own.

import "./dock.css";

import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";

import { ResizeHandle } from "../../ui/ResizeHandle";
import { boxOf } from "../browser/bounds";
import { holdWhile, useOccludes } from "../browser/occlusion";
import { useShowing } from "../browser/show";
import { clampWidth, DOCK_WIDTH, dockLayout, keepWidth, loadWidth, OVER_BELOW, roomForPanels } from "./dock";
import { setChatOpen, useFront } from "./front";
import { useActivePage } from "./open-pages";
import { useSpace } from "./use-space";
import { useFoldWithEscape, useFrameActions, useMakeWay, useShownChat, usesOf } from "./use-shown-chat";
import { Conversation } from "./view/Conversation";

const uses = usesOf("side");

/** The width of the window, for the least a column at the side needs. */
function useWindowWidth(): number {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const read = () => setWidth(window.innerWidth);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, []);
  return width;
}

export function MainChat() {
  const box = useRef<HTMLElement>(null);
  const id = useShownChat("side", box);
  const page = useActivePage();
  const actions = useFrameActions("side", id);
  const [wanted, setWanted] = useState(loadWidth);
  // The chat is on the page once there is a thread to show.
  const { space } = useSpace(box, id !== null);
  const beside = clampWidth(wanted, space);
  const over = useWindowWidth() < OVER_BELOW || dockLayout(space, beside) !== "docked";
  // Over the page it takes nothing from it: it is as wide as the person wants it.
  const width = over ? clampWidth(wanted) : beside;
  useLayoutEffect(() => {
    useFront.setState({ over });
    return () => useFront.setState({ over: false });
  }, [over]);
  // The first panel is not measured yet, so `space` still counts its room.
  useMakeWay((first) => (over || (first && !roomForPanels(space))) && setChatOpen("side", false));
  useFoldWithEscape(box, id, "side", over);

  // A browser tab's native view draws above anything the window draws, so it is told what the chat covers.
  const presenting = useShowing((s) => s.count > 0);
  useOccludes(over && id !== null && !presenting, () => (box.current ? boxOf(box.current.getBoundingClientRect()) : null));

  if (!id) return null;
  return (
    <aside
      ref={box}
      className="kasten-chat-dock"
      aria-label="Main chat"
      data-chat="side"
      data-over={over || undefined}
      style={{ "--chat-dock-width": `${width}px` } as CSSProperties}
      {...uses}
      // A browser tab's view would swallow the pointer as the edge's drag crosses it.
      onPointerDownCapture={(event) => {
        uses.onPointerDownCapture();
        if ((event.target as Element).closest('[role="separator"]')) holdWhile("chat-dock");
      }}
    >
      <Conversation id={id} variant="dock" page={page} autoFocus={false} frame={actions} />
      <ResizeHandle
        label="Resize the chat"
        edge="left"
        width={width}
        min={DOCK_WIDTH.min}
        max={clampWidth(DOCK_WIDTH.max, over ? Number.POSITIVE_INFINITY : space)}
        initial={DOCK_WIDTH.initial}
        // Straight to the page: the chat is not drawn again while the edge is dragged.
        onChange={(next) => box.current?.style.setProperty("--chat-dock-width", `${next}px`)}
        onCommit={(next) => {
          setWanted(next);
          keepWidth(next);
        }}
      />
    </aside>
  );
}
