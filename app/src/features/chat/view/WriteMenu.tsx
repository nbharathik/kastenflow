// The "…" menu of a page's or a deck's own chat: what the chat changed stays
// reachable here when its chip under the thread is hidden. (How changes reach
// your notes is chosen in the message box: ChangesChoice.tsx.) Not there while
// it has nothing to offer.

import "../review/chat-review.css";

import { Menu } from "../../../shell/Menu";
import type { MenuEntry } from "../../../shell/menu-types";
import { Icon } from "../../../ui/Icon";
import { isAgentProvider } from "../agents/names";
import type { Thread } from "../thread";
import { useChatLinks } from "./links";
import { useSessionUi } from "./session-ui";

export function WriteMenu({ thread }: { thread: Pick<Thread, "id" | "streaming" | "changed" | "session" | "undone"> & Partial<Pick<Thread, "provider">> }) {
  const links = useChatLinks();
  const { session } = thread;
  // A coding agent changes notes in a session of its own, which History lists.
  if (!thread.changed || !session || isAgentProvider(thread.provider)) return null;
  const entries: MenuEntry[] = [];
  if (!thread.undone && !thread.streaming) entries.push({ label: "Undo this chat's changes", icon: <Icon name="undo" className="size-4" />, onSelect: () => useSessionUi.getState().askUndo(thread.id) });
  entries.push({ label: "See in History", icon: <Icon name="history" className="size-4" />, onSelect: () => links.showSession(session) });
  return (
    <span className="kasten-chat-write">
      <Menu label="Chat options" buttonClass="kasten-chat-icon-button" items={entries}>
        <Icon name="more" className="size-4" />
      </Menu>
    </span>
  );
}
