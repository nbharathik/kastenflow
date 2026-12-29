import { focusIsLost } from "../../../ui/place";
import { focusComposer } from "../focus";
import { useChat } from "../store";
import { isEmptyThread } from "../thread";

/** A new chat. An empty chat is new enough. A chat tied to a page hands the tie to the new one and stays in the list. */
export function newChat(): void {
  const chat = useChat.getState();
  const current = chat.active ? chat.threads[chat.active] : undefined;
  if (current && isEmptyThread(current)) return;
  // The button that was pressed is switched off in an empty chat, or gone with its list: what comes next is to write.
  const write = () => requestAnimationFrame(() => focusIsLost() && focusComposer());
  if (current?.bound) return void chat.newThreadFrom(current.id, { open: true }).then(write);
  chat.start({ open: true });
  write();
}
