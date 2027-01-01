// The window's two chats (front.ts): the mini chat with its round button, in
// the pages' room, and the main chat beside it. Their code loads when one is
// first opened (or when the pointer is on the button), and a chat is then
// kept: folded, it is out of sight with its place, its half-written words and
// its running answer.

import { Activity, useState } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { usePresence } from "../../lib/presence";
import { useShell } from "../../lib/store";
import { ViewBoundary } from "../../ui/ViewBoundary";
import { AiButton } from "./AiButton";

/** As long as the mini chat takes to fade out (dock.css). */
const FOLD_MS = 140;

const MiniChat = lazyNow(() => import("./MiniChat").then((m) => m.MiniChat));
const MainChat = lazyNow(() => import("./MainChat").then((m) => m.MainChat));

// Only ahead of time: a load that fails here is tried again, and told, when the chat opens.
const warm = () => void MiniChat.load().catch(() => {});

/** True from the first time `open` is. */
function useOnceOpen(open: boolean): boolean {
  const [once, setOnce] = useState(open);
  if (open && !once) setOnce(true);
  return once || open;
}

export function MiniHost() {
  const open = useShell((s) => s.miniOpen && !s.focusMode);
  const { present, state } = usePresence(open, FOLD_MS);
  return (
    <>
      {useOnceOpen(open) && (
        <ViewBoundary place="mini-chat">
          <Activity mode={present ? "visible" : "hidden"}>
            <MiniChat closing={state === "closing"} />
          </Activity>
        </ViewBoundary>
      )}
      <AiButton warm={warm} />
    </>
  );
}

/** A column is there or gone in one picture, like all that takes room from the page. */
export function MainHost() {
  const open = useShell((s) => s.chatOpen && !s.focusMode);
  return useOnceOpen(open) ? (
    <ViewBoundary place="chat">
      <Activity mode={open ? "visible" : "hidden"}>
        <MainChat />
      </Activity>
    </ViewBoundary>
  ) : null;
}
