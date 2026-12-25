// The "…" menu of a page's or a deck's own chat: "What the AI saw" lists the
// pages that went out in it, and what the chat changed stays reachable here
// when its chip under the thread is hidden. (How changes reach your notes is
// chosen in the message box: ChangesChoice.tsx.)

import "../review/chat-review.css";

import { lazy, Suspense, useState } from "react";

import { Menu } from "../../../shell/Menu";
import type { MenuEntry } from "../../../shell/menu-types";
import { Icon } from "../../../ui/Icon";
import { isAgentProvider } from "../agents/names";
import type { Thread } from "../thread";
import { useChatLinks } from "./links";
import { useSessionUi } from "./session-ui";

const SawDialog = lazy(() => import("../saw/SawDialog"));

export function WriteMenu({ thread }: { thread: Pick<Thread, "id" | "streaming" | "changed" | "session" | "undone"> & Partial<Pick<Thread, "provider">> }) {
  const links = useChatLinks();
  const [saw, setSaw] = useState(false);
  const { session } = thread;
  const entries: MenuEntry[] = [];
  // A coding agent changes notes in a session of its own, which History lists.
  if (thread.changed && session && !isAgentProvider(thread.provider)) {
    if (!thread.undone && !thread.streaming) entries.push({ label: "Undo this chat's changes", icon: <Icon name="undo" className="size-4" />, onSelect: () => useSessionUi.getState().askUndo(thread.id) });
    entries.push({ label: "See in History", icon: <Icon name="history" className="size-4" />, onSelect: () => links.showSession(session) }, "divider");
  }
  entries.push({ label: "What the AI saw", icon: <Icon name="eye" className="size-4" />, onSelect: () => setSaw(true) });
  return (
    <span className="kasten-chat-write">
      <Menu label="Chat options" buttonClass="kasten-chat-icon-button" items={entries}>
        <Icon name="more" className="size-4" />
      </Menu>
      {saw && (
        <Suspense fallback={null}>
          <SawDialog id={thread.id} onClose={() => setSaw(false)} />
        </Suspense>
      )}
    </span>
  );
}
