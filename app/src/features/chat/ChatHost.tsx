// The AI beside the page: the round button at the lower right, and the chat
// it opens. The chat's own code loads when it is first opened (or when the
// pointer is on the button), and it is then kept: folded, it is out of sight
// with its place, its half-written words and its running answer.

import { Activity, useState } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { useShell } from "../../lib/store";
import { usePresence } from "../../lib/presence";
import { ViewBoundary } from "../../ui/ViewBoundary";
import { AiButton } from "./AiButton";
import { useFrame } from "./frame";

/** As long as the pop-up takes to fold (dock.css). */
const FOLD_MS = 140;

const ChatDock = lazyNow(() => import("./ChatDock").then((m) => m.ChatDock));

// Only ahead of time: a load that fails here is tried again, and told, when the chat opens.
const warm = () => void ChatDock.load().catch(() => {});

export default function ChatHost() {
  const open = useShell((s) => s.chatOpen && !s.focusMode);
  // The pop-up folds back into its button; a column is gone at once.
  const popup = useFrame((s) => s.form === "popup");
  const { present, state } = usePresence(open, popup ? FOLD_MS : 0);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <>
      {opened && (
        <ViewBoundary place="chat">
          <Activity mode={present ? "visible" : "hidden"}>
            <ChatDock closing={state === "closing"} />
          </Activity>
        </ViewBoundary>
      )}
      <AiButton open={open} warm={warm} />
    </>
  );
}
