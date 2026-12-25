// The AI beside the page: the round button at the lower right, and the chat
// it opens. The chat's own code loads when it is first opened (or when the
// pointer is on the button), and it is then kept: folded, it is out of sight
// with its place, its half-written words and its running answer.

import { Activity, lazy, Suspense, useState } from "react";

import { useShell } from "../../lib/store";
import { usePresence } from "../../lib/presence";
import { ViewBoundary } from "../../ui/ViewBoundary";
import { AiButton } from "./AiButton";

const loadDock = () => import("./ChatDock");
const ChatDock = lazy(() => loadDock().then((m) => ({ default: m.ChatDock })));

/** As long as the pop-up takes to fold (dock.css). */
const FOLD_MS = 140;

// Only ahead of time: a load that fails here is tried again, and told, when the chat opens.
const warm = () => void loadDock().catch(() => {});

export default function ChatHost() {
  const open = useShell((s) => s.chatOpen && !s.focusMode);
  const { present, state } = usePresence(open, FOLD_MS);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <>
      {opened && (
        <ViewBoundary place="chat">
          <Suspense fallback={null}>
            <Activity mode={present ? "visible" : "hidden"}>
              <ChatDock closing={state === "closing"} />
            </Activity>
          </Suspense>
        </ViewBoundary>
      )}
      <AiButton open={open} warm={warm} />
    </>
  );
}
