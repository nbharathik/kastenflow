// The Chat view's column of chats, beside the conversation. In a narrow pane
// it makes room, and the chats open under the chat's name instead.

import { SideEdge } from "../../../ui/SideEdge";
import { ChatList } from "./ChatList";

export function ThreadList({ active }: { active: string }) {
  return (
    <aside className="kasten-chat-threads" aria-label="Chats">
      <ChatList active={active} main />
      <p className="kasten-chat-threads-hint">Chats are kept on this computer, not in your vault. Save one to keep it in chats/.</p>
      <SideEdge of="chats" label="Resize the list of chats" edge="right" min={200} max={480} rest={400} />
    </aside>
  );
}
