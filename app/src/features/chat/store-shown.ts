// Which thread each of the window's two chats shows (front.ts says what they
// are). `active` is the thread of the chat in front, and the Chat view's;
// `behind` is the other chat's. No thread is in both.

import type { StoreApi } from "zustand";

import { bringToFront, chatIsOpen, otherChat, type ChatForm } from "./front";
import type { ChatState } from "./store";
import type { Persistence } from "./store-persist";

/** The thread one of the two chats shows; none until it has one. */
export function shownIn(s: Pick<ChatState, "threads" | "active" | "behind" | "front">, form: ChatForm): string | null {
  const id = s.front === form ? s.active : s.behind;
  return id !== null && s.threads[id] ? id : null;
}

export function shownActions(api: StoreApi<ChatState>, kept: Persistence): Pick<ChatState, "open" | "handOver"> {
  const { getState: get, setState: set } = api;

  /** Shows a thread of this window where the person is. */
  const show = (id: string) => {
    const { front, behind } = get();
    if (behind !== id) return set({ active: id, failedOpen: null });
    // The other chat has it. It comes to the front with it, unless it is folded while this one is open: then the two change threads.
    if (chatIsOpen(front) && !chatIsOpen(otherChat(front))) set((s) => ({ active: id, behind: s.active, failedOpen: null }));
    else bringToFront(otherChat(front));
  };

  return {
    open(id) {
      if (get().threads[id]) return show(id);
      if (!get().saved[id]) return;
      // A chat put away here (Archived) is the person's to bring back.
      kept.allow(id);
      void kept.adopt(id).then((there) => {
        if (there) show(id);
        // Not an empty new thread: the view says it could not be read and offers a way on.
        else if (get().adoptFailures[id]) set({ failedOpen: id });
      });
    },

    handOver() {
      set((s) => ({ active: null, behind: s.active }));
      bringToFront(otherChat(get().front));
    },
  };
}
