import { useChat } from "../store";
import { isEmptyThread } from "../thread";

/** A new chat. An empty chat is new enough. A chat tied to a page hands the tie to the new one and stays in the list. */
export function newChat(): void {
  const chat = useChat.getState();
  const current = chat.active ? chat.threads[chat.active] : undefined;
  if (current && isEmptyThread(current)) return;
  if (current?.bound) void chat.newThreadFrom(current.id, { open: true });
  else chat.start({ open: true });
}
