// The window's chat, the same wherever you are: one conversation, grounded in
// the page you are looking at. A new chat starts with that page alone; its
// chip follows the page in the focused pane while "Follow active page" is on,
// and anything pinned or added stays.
//
// It has two frames, and is the same elements in both, so changing between
// them loses nothing: a pop-up over the page, in a corner of the person's
// choice and as large as they drag it, and a column at the side, 320 to 720
// wide. Where the window has no room for a column beside the page, it is the
// pop-up, so the chat never hides the page. Folded, it stays as it was out of
// sight (ChatHost.tsx), and an answer goes on.

import "./dock.css";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import { useShell } from "../../lib/store";
import { ResizeHandle } from "../../ui/ResizeHandle";
import { useBoards } from "../boards/store";
import { boxOf } from "../browser/bounds";
import { holdWhile, useOccludes } from "../browser/occlusion";
import { useShowing } from "../browser/show";
import { useWorkspace } from "../workspace/store";
import { followChip } from "./binding/target";
import { useSwitchMode } from "./binding/use-switch-mode";
import { clampWidth, DOCK_WIDTH, dockLayout, keepWidth, loadWidth, POPUP_BELOW, roomForPanels } from "./dock";
import { foldChat, giveUpBox, leaveChat } from "./focus";
import { useFrame, type ChatFrameActions } from "./frame";
import { otherCorners } from "./popup-place";
import { hasNoProvider } from "./no-provider";
import { activePlace, useActivePage, useActiveTarget } from "./open-pages";
import { usePanelPrefs } from "./panel-prefs";
import { usePanels } from "./panels/state";
import { PopupEdges } from "./PopupEdges";
import { usePopup } from "./use-popup";
import { useSelectionContext } from "./selection/use-selection";
import { useChat } from "./store";
import { following } from "./thread";
import { useSideDock } from "./use-side";
import { useSpace } from "./use-space";
import { Conversation, useChatSetup } from "./view/Conversation";
import { useWebInView } from "../browser/web-in-view";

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

/** Whether something over or in the chat has Esc for itself: a menu, a list of choices, a dialog. */
const escapeIsTaken = (chat: Element) => document.querySelector('[aria-modal="true"], [role="menu"]') !== null || chat.querySelector('[role="listbox"], [role="dialog"]') !== null;

/** Esc in the pop-up: the first stops the answer, the next folds it. */
function useFoldWithEscape(chat: { current: HTMLElement | null }, id: string | null, on: boolean): void {
  useEffect(() => {
    if (!on || !id) return;
    const onKey = (event: KeyboardEvent) => {
      const el = chat.current;
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || !el || !(event.target instanceof Node) || !el.contains(event.target) || escapeIsTaken(el)) return;
      event.preventDefault();
      const thread = useChat.getState().threads[id];
      if (thread?.streaming) {
        if (!thread.stopping) void useChat.getState().stop(id);
      } else foldChat();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chat, id, on]);
}

export function ChatDock({ closing = false }: { closing?: boolean }) {
  useChatSetup();
  const active = useChat((s) => (s.active && s.threads[s.active] ? s.active : null));
  const follows = useChat((s) => (s.active && s.threads[s.active] ? following(s.threads[s.active]!) : true));
  const none = useChat((s) => hasNoProvider(s.providers));
  const page = useActivePage();
  const dock = useRef<HTMLElement>(null);
  const wants = usePanelPrefs((s) => s.form);
  const web = useWebInView();
  const button = usePanelPrefs((s) => s.button) && !web;
  const [wanted, setWanted] = useState(loadWidth);
  // The chat is on the page once there is a thread to show.
  const mounted = active !== null;
  const { space } = useSpace(dock, mounted);
  const width = clampWidth(wanted, space);
  const fits = useWindowWidth() >= POPUP_BELOW && dockLayout(space, width) === "docked";
  const form = wants === "side" && fits ? "side" : "popup";
  const popup = usePopup(dock, { on: form === "popup" && mounted, closing, button });
  useSideDock(dock, form, mounted && !closing);
  const sheet = form === "popup" && !popup.canMove;
  useLayoutEffect(() => {
    useFrame.setState({ form, sheet });
  }, [form, sheet]);

  // There is always a thread to write in.
  useLayoutEffect(() => {
    const chat = useChat.getState();
    if (!chat.active || !chat.threads[chat.active]) chat.start({ open: true });
  }, [active]);

  // What is in front (a page, deck, whiteboard, diagram or document) is the thread's chip, while it follows.
  // A tab with none of those (Settings, Trash) leaves the chip as it was.
  const target = useActiveTarget();
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const chip = useMemo(() => followChip(target, notes, boards), [target, notes, boards]);
  const chipId = chip ? `${chip.kind}\u0000${chip.ref.join("\u0000")}\u0000${chip.label}` : "";
  const hasTarget = target !== null;
  useEffect(() => {
    if (!active || !follows || !hasTarget) return;
    // A target whose chip cannot be made yet (a page the list does not have) takes the old chip away rather than leave it standing for something else.
    useChat.getState().followPage(active, chip);
    // The chip is made from the target's path and title only.
  }, [active, follows, chipId, hasTarget]);
  // The settings "When I switch pages": the page's own chat, or a new one for each page.
  useSwitchMode(target);
  // Selected text becomes a chip (Settings → "Selected text").
  useSelectionContext(active);

  // The Chat view shows the same chat: there are never two of it.
  const chatInFront = useWorkspace((s) => activePlace(s)?.view === "chat");
  useEffect(() => {
    if (chatInFront) useShell.getState().toggleChat(false);
  }, [chatInFront]);

  // A page's own AI panel that opens beside the page needs the room the chat has, or stands under it: the chat makes way.
  const panels = usePanels((s) => s.list.length);
  const had = useRef(panels);
  // Folded, the chat hears nothing: panels opened meanwhile are not new ones as it comes back, or it would fold again at once.
  useEffect(() => {
    had.current = usePanels.getState().list.length;
  }, []);
  useEffect(() => {
    const [more, first] = [panels > had.current, had.current === 0];
    had.current = panels;
    // The first panel is not measured yet, so `space` still counts its room.
    if (more && (form === "popup" || (first && !roomForPanels(space)))) useShell.getState().toggleChat(false);
  }, [panels, form, space]);

  useFoldWithEscape(dock, active, form === "popup");
  // With no AI set up there is no box for the cursor to go to.
  useEffect(() => {
    if (none && dock.current) giveUpBox(dock.current);
  }, [none, mounted]);

  // A browser tab's native view draws above anything the window draws, so it is told what the pop-up covers.
  // Not while a slide show holds the whole window: the show's hold already covers it.
  const presenting = useShowing((s) => s.count > 0);
  useOccludes(form === "popup" && mounted && !presenting, () => (dock.current ? boxOf(dock.current.getBoundingClientRect()) : null));

  if (!active) return null;
  const setForm = (next: "popup" | "side") => usePanelPrefs.getState().set({ form: next });
  const frame: ChatFrameActions = {
    form,
    fold: foldChat,
    ...(form === "popup" && fits ? { side: () => setForm("side") } : {}),
    ...(form === "side" ? { popup: () => setForm("popup") } : {}),
    full: () => {
      useChat.getState().open(active);
      leaveChat();
      useWorkspace.getState().go({ view: "chat" }, "tab");
      useShell.getState().toggleChat(false);
    },
    ...(form === "popup" && popup.canMove ? { grip: popup.grip, moves: otherCorners(popup.place.corner).map(({ label, corner }) => ({ label, run: () => popup.moveTo(corner) })) } : {}),
  };
  return (
    <aside
      ref={dock}
      className="kasten-chat-dock"
      aria-label="Chat dock"
      data-form={form}
      data-corner={form === "popup" ? popup.place.corner : undefined}
      data-sheet={sheet || undefined}
      style={(form === "side" ? { "--chat-dock-width": `${width}px` } : popup.style) as CSSProperties}
      inert={closing ? true : undefined}
      // A browser tab's view would swallow the pointer as the drag crosses it.
      onPointerDownCapture={(e) => (e.target as Element).closest('[role="separator"]') && holdWhile("chat-dock")}
    >
      <Conversation id={active} variant="dock" page={page} autoFocus={false} frame={frame} />
      {form === "side" ? (
        <ResizeHandle
          label="Resize the chat"
          edge="left"
          width={width}
          min={DOCK_WIDTH.min}
          max={clampWidth(DOCK_WIDTH.max, space)}
          initial={DOCK_WIDTH.initial}
          // Straight to the page: the chat is not drawn again while the edge is dragged.
          onChange={(next) => dock.current?.style.setProperty("--chat-dock-width", `${next}px`)}
          onCommit={(next) => {
            setWanted(next);
            keepWidth(next);
          }}
        />
      ) : (
        popup.canMove && <PopupEdges popup={popup} />
      )}
    </aside>
  );
}
