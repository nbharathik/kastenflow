// What the window's two chat buttons say about the chats that work or
// finished out of sight, each chat on one of them only: the round button
// speaks for the mini chat's conversation, the one at the top for all others
// (and for the mini chat's too, where the round one is not in sight). The
// numbers come from a small store (features/chat/unread.ts) that does not load
// the chat. In the app the chat is brought up once the window is idle, so a
// chat that worked while the app was closed, or still works, shows on its
// button without opening a chat.

import { useEffect } from "react";

import type { ChatForm } from "../features/chat/front";
import { useRoundButton } from "../features/chat/round-button";
import { unreadCount, useUnread } from "../features/chat/unread";
import { inTauri } from "../lib/api";
import { useShell } from "../lib/store";
import type { IconBadge } from "../ui/Button";

/** Brings the chat up (it lists the saved chats and picks up those that still work). */
function bringUpChat(): void {
  void import("../features/chat/store").then(({ useChat }) => void (useChat.getState().savedLoaded || useChat.getState().loadSaved()));
}

/** Once in the window, by what is always there. */
export function useChatBroughtUp(): void {
  useEffect(() => {
    if (!inTauri()) return;
    // Not on the way to the first screen: when the window has nothing better to do.
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback(bringUpChat, { timeout: 4000 }) : (setTimeout(bringUpChat, 1500) as unknown as number);
    return () => (typeof cancelIdleCallback === "function" ? cancelIdleCallback(idle) : clearTimeout(idle));
  }, []);
}

/** What the button of the chat `form` says; nothing of a chat that is open in sight. */
export function useChatBackground(form: ChatForm): { badge: IconBadge | null; describe: string | undefined } {
  const [miniOpen, mainOpen] = [useShell((s) => s.miniOpen), useShell((s) => s.chatOpen)];
  // The mini chat is in sight, or has its own button to say it.
  const miniSays = useRoundButton() || miniOpen;
  const working = useUnread(({ working, chats: { popup, side } }) => (form === "popup" ? Number(popup.works && !miniOpen) : working - Number(popup.works && miniSays) - Number(side.works && mainOpen)));
  const waiting = useUnread((s) => {
    const { id } = s.chats.popup;
    const mini = Number(id !== null && id in s.unseen);
    return form === "popup" ? mini : unreadCount(s) - (miniSays ? mini : 0);
  });
  // What needs a look comes before what is still going on.
  if (waiting > 0) return { badge: { kind: "count", count: waiting }, describe: waiting === 1 ? "A chat finished or needs you" : `${waiting} chats finished or need you` };
  if (working > 0) return { badge: { kind: "working" }, describe: working === 1 ? "A chat is working" : `${working} chats are working` };
  return { badge: null, describe: undefined };
}
