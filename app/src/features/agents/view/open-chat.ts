// From an agent of the app's own chat to its conversation.

import { useChat } from "../../chat/store";
import { openChat } from "../../chat/frame";
import { useWorkspace } from "../../workspace/store";

/** Opens the chat whose changes are `session`'s; one not open in this window is found in the list of the Chat view. */
export function openChatOf(session: string | null): void {
  const chat = useChat.getState();
  const thread = session === null ? undefined : Object.values(chat.threads).find((t) => t.session === session);
  if (!thread) return useWorkspace.getState().go({ view: "chat" });
  chat.open(thread.id);
  openChat();
}
