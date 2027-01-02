// The "…" menu in a chat's header: everything to do with the chat as a whole.
// Its tie to a page is made and undone here. A tied chat is the one the window
// shows when that page comes to the front (Settings → AI → Chat, "When I
// switch pages").

import { lazy, Suspense, useState } from "react";

import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Icon, type IconName } from "../../../ui/Icon";
import { useWorkspace } from "../../workspace/store";
import { saveChat } from "../actions";
import { isAgentProvider } from "../agents/names";
import { bindingOf, bindingTitle } from "../binding/target";
import { deleteChat } from "../delete-chat";
import type { ChatFrameActions } from "../frame";
import { useActiveTarget, type ActiveTarget } from "../open-pages";
import { usePins } from "../pins";
import { useChat } from "../store";
import { isEmptyThread, type Thread } from "../thread";
import { useChatLinks } from "./links";
import { useSessionUi } from "./session-ui";

const NOUN: Record<ActiveTarget["kind"], string> = { page: "page", deck: "deck", board: "whiteboard", diagram: "diagram", latex: "document" };

const SawDialog = lazy(() => import("../saw/SawDialog"));

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** The places one of the window's chats can go that have no button in its header. */
function places(frame: ChatFrameActions): MenuEntry[] {
  if (frame.form === "popup") return [{ label: "Open in the Chat view", icon: icon("expand"), onSelect: frame.full }, ...(frame.corners ?? []).map(({ label, run }) => ({ label, onSelect: run }))];
  return frame.move ? [{ label: "Open as the mini chat", icon: icon("sparkle"), onSelect: frame.move }] : [];
}

export function ChatOptions({ thread, frame, onRename }: { thread: Thread; frame?: ChatFrameActions; onRename: () => void }) {
  const links = useChatLinks();
  const [saw, setSaw] = useState(false);
  const pinned = usePins((s) => s.ids.includes(thread.id));
  const notes = useWorkspace((s) => s.notes);
  const target = useActiveTarget();
  const empty = isEmptyThread(thread);
  const items: MenuEntry[] = [{ label: "Rename", icon: icon("edit"), onSelect: onRename }];
  if (!empty) items.push({ label: pinned ? "Unpin" : "Pin to the top", icon: icon(pinned ? "pin-off" : "pin"), onSelect: () => usePins.getState().pin(thread.id, !pinned) });
  if (thread.messages.length > 0 && !thread.streaming) items.push({ label: "Save as a note", icon: icon("download"), onSelect: () => void saveChat(thread.id) });

  if (thread.messages.length > 0) items.push({ label: "What the AI saw", icon: icon("eye"), onSelect: () => setSaw(true) });

  // Tie it to what is in front, unless it is tied to that already.
  const { bound } = thread;
  const here = target ? bindingOf(target, notes) : null;
  const same = Boolean(bound && here && bound.kind === here.kind && (bound.id && here.id ? bound.id === here.id : bound.path === here.path));
  if (here && target && !same) items.push({ label: `Tie to this ${NOUN[target.kind]}`, icon: icon("link"), onSelect: () => void useChat.getState().bind(thread.id, here) });
  if (bound) items.push({ label: `Untie from ${bindingTitle(bound, notes)}`, icon: icon("link"), onSelect: () => void useChat.getState().unbind(thread.id) });

  // What the chat changed stays reachable here when its line above the message box is hidden.
  // Not for a coding agent: it changes notes in a session of its own, which History lists.
  if (thread.changed && thread.session && !isAgentProvider(thread.provider)) {
    const session = thread.session;
    items.push("divider");
    if (!thread.undone && !thread.streaming) items.push({ label: "Undo this chat's changes", icon: icon("undo"), onSelect: () => useSessionUi.getState().askUndo(thread.id) });
    items.push({ label: "See in History", icon: icon("history"), onSelect: () => links.showSession(session) });
  }
  const elsewhere = frame ? places(frame) : [];
  if (elsewhere.length > 0) items.push("divider", ...elsewhere);
  if (!empty) items.push("divider", { label: "Delete", icon: icon("trash"), danger: true, onSelect: () => void deleteChat(thread.id) });
  return (
    <>
      <Menu label="Chat options" buttonClass="kasten-chat-icon-button" items={items}>
        <Icon name="more" className="size-4" />
      </Menu>
      {saw && (
        <Suspense fallback={null}>
          <SawDialog id={thread.id} onClose={() => setSaw(false)} />
        </Suspense>
      )}
    </>
  );
}
