// The mini chat: a small window over the page, in a corner of the person's
// choice and as large as they drag it, opened and folded by the round button
// at the lower right. It stands in the pages' room, so it never covers what is
// beside them: the side stack, a page's AI panel, the main chat (MainChat.tsx).

import "./dock.css";

import { useLayoutEffect, useRef } from "react";

import { boxOf } from "../browser/bounds";
import { useOccludes } from "../browser/occlusion";
import { useShowing } from "../browser/show";
import { useWebInView } from "../browser/web-in-view";
import { setChatOpen, useFront } from "./front";
import { useActivePage } from "./open-pages";
import { PopupEdges } from "./PopupEdges";
import { otherCorners } from "./popup-place";
import { usePopup } from "./use-popup";
import { useFoldWithEscape, useFrameActions, useMakeWay, useShownChat, usesOf } from "./use-shown-chat";
import { Conversation } from "./view/Conversation";

const uses = usesOf("popup");

export function MiniChat({ closing = false }: { closing?: boolean }) {
  const box = useRef<HTMLElement>(null);
  const id = useShownChat("popup", box, closing);
  const page = useActivePage();
  const actions = useFrameActions("popup", id);
  const popup = usePopup(box, { on: id !== null, button: !useWebInView() });
  const sheet = !popup.canMove;
  useLayoutEffect(() => {
    useFront.setState({ sheet });
    return () => useFront.setState({ sheet: false });
  }, [sheet]);
  // That panel is a chat about the page right beside it.
  useMakeWay(() => setChatOpen("popup", false));
  useFoldWithEscape(box, id, "popup");

  // A browser tab's native view draws above anything the window draws, so it is told what the mini chat covers.
  // Not while a slide show holds the whole window: the show's hold already covers it.
  const presenting = useShowing((s) => s.count > 0);
  useOccludes(id !== null && !presenting, () => (box.current ? boxOf(box.current.getBoundingClientRect()) : null));

  if (!id) return null;
  const corners = otherCorners(popup.place.corner).map(({ label, corner }) => ({ label, run: () => popup.moveTo(corner) }));
  return (
    <aside
      ref={box}
      className="kasten-chat-dock"
      aria-label="Mini chat"
      data-chat="popup"
      data-corner={popup.place.corner}
      data-sheet={sheet || undefined}
      data-closing={closing || undefined}
      style={popup.style}
      inert={closing ? true : undefined}
      {...uses}
    >
      <Conversation id={id} variant="dock" page={page} autoFocus={false} frame={{ ...actions, ...(sheet ? {} : { grip: popup.grip, corners }) }} />
      {!sheet && <PopupEdges popup={popup} />}
    </aside>
  );
}
