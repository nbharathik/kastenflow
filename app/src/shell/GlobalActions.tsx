// The window's own actions, always at the top right: the side stack (to look
// at other pages beside this one) and, at the end, the main chat. While chats
// work, or one needs you, a button that lists them stands before these, so
// neither moves. The chat's button pulses a dot while a chat works out of sight
// and carries a count of those that finished or need you meanwhile.

import { useRef } from "react";

import { lazyNow } from "../lib/lazy-now";
import { foldChat } from "../features/chat/focus";
import { openChat } from "../features/chat/frame";
import { useFront } from "../features/chat/front";
import { useUnread } from "../features/chat/unread";
import { useShell } from "../lib/store";
import { keyTitle } from "../features/shortcuts/store";
import { useWorkspace } from "../features/workspace/store";
import { IconButton } from "../ui/Button";
import { useChatBackground, useChatBroughtUp } from "./chat-background";
import { useRunningChats } from "./running-chats";

// The list of running chats loads when it first opens; the button only needs the counts the window already keeps.
const RunningChats = lazyNow(() => import("./RunningChats").then((m) => m.default));

export function GlobalActions() {
  useChatBroughtUp();
  const stackOpen = useWorkspace((s) => s.stackOpen);
  const working = useUnread((s) => s.working);
  const needs = useUnread((s) => Object.values(s.unseen).filter((o) => o === "needs").length);
  const running = useRunningChats((s) => s.open);
  const box = useRef<HTMLDivElement>(null);
  const runningButton = useRef<HTMLButtonElement>(null);
  const busy = working + needs;
  return (
    <div ref={box} className="relative flex shrink-0 items-center gap-0.5 self-center pl-1 pr-2">
      {busy > 0 && (
        <IconButton
          ref={runningButton}
          icon="agent"
          label="Running chats"
          title={keyTitle(working > 0 ? `${working === 1 ? "A chat is" : `${working} chats are`} working. Show what is running` : "A chat stopped and needs you. Show what is running", "running-chats")}
          size="sm"
          active={running}
          aria-expanded={running}
          aria-haspopup="dialog"
          onClick={() => useRunningChats.getState().show()}
        />
      )}
      <IconButton
        icon="glance"
        label="Side stack"
        title={keyTitle("Side stack", "stack")}
        size="sm"
        active={stackOpen}
        aria-pressed={stackOpen}
        onClick={() => useWorkspace.getState().toggleStack()}
      />
      <ChatButton />
      {running && (
        <RunningChats anchor={busy > 0 ? runningButton : box} />
      )}
    </div>
  );
}

/** Opens the main chat, and closes it. */
function ChatButton() {
  const open = useShell((s) => s.chatOpen);
  const { badge, describe } = useChatBackground("side");
  // The chat's key opens the one used last.
  const byKey = useFront((s) => s.front === "side");
  const title = describe ? `Main chat. ${describe}` : "Main chat";
  return (
    <IconButton
      icon="chat"
      label="Main chat"
      title={byKey ? keyTitle(title, "chat-dock") : title}
      size="sm"
      active={open}
      aria-pressed={open}
      badge={badge}
      aria-description={describe}
      // The caret and what is selected stay in the page until the chat has the cursor.
      onPointerDown={(event) => event.preventDefault()}
      onClick={() => (open ? foldChat("side") : openChat({ form: "side" }))}
    />
  );
}
