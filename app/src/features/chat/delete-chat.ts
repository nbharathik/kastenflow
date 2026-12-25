// "Delete" on a chat: it leaves the list and lies in Archived, where it is
// deleted for good only when the person says so. Undo brings it back as it
// was: its tie to a page, its pin, and on screen if it was there.

import { useWorkspace } from "../workspace/store";
import { usePins } from "./pins";
import { useChat } from "./store";
import { isEmptyThread, threadTitle } from "./thread";

export async function deleteChat(id: string): Promise<void> {
  const chat = useChat.getState();
  const thread = chat.threads[id];
  const title = thread ? threadTitle(thread) : chat.saved[id]?.title || "Chat";
  const bound = thread?.bound ?? chat.saved[id]?.bound ?? null;
  const pinned = usePins.getState().ids.includes(id);
  const shown = chat.active === id;
  const went = thread ? await chat.discard(id) : await chat.archive(id);
  if (!went) return;
  usePins.getState().pin(id, false);
  if (thread && isEmptyThread(thread)) return;
  useWorkspace.getState().toast(`“${title}” is in Archived`, {
    label: "Undo",
    run: async () => {
      const now = useChat.getState();
      // Whether it was still archived does not matter; that it could not be brought back does, and is said there.
      await now.unarchive(id);
      if (useChat.getState().saved[id]?.archived) return false;
      if (bound) await now.bind(id, bound);
      if (pinned) usePins.getState().pin(id, true);
      const front = now.active ? now.threads[now.active] : undefined;
      if (shown && (!front || isEmptyThread(front))) now.open(id);
      return true;
    },
  });
}

/** Gives a chat another name; one kept from an earlier run is brought in first. An empty name goes back to its first question. */
export async function renameChat(id: string, title: string): Promise<void> {
  if (await useChat.getState().adopt(id)) useChat.getState().rename(id, title);
  else useWorkspace.getState().toast("This chat could not be opened, so its name is as it was", "failed");
}
