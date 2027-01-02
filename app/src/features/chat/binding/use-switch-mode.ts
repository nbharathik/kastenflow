// "When I switch pages" (Settings → AI → Chat). Keep this chat: nothing
// happens here. Use that page's chat: the chat in front shows the one tied to
// the page in front, and a page without one gets a new chat that is tied when
// its first message is sent. Start a new chat: each page opened gets a fresh
// chat. With both of the window's chats open, the other keeps what it has.

import { useEffect, useRef } from "react";

import { useWorkspace } from "../../workspace/store";
import { chatIsOpen, otherChat } from "../front";
import type { ActiveTarget } from "../open-pages";
import { usePanelPrefs } from "../panel-prefs";
import { useChat } from "../store";
import { isEmptyThread } from "../thread";
import { bindingOf } from "./target";

/** Acts on the page in front changing, as the setting says; the chat that is not in front only takes note of it. The first page seen is not
 * a switch, except that a tied chat is found for it. */
export function useSwitchMode(target: ActiveTarget | null, inFront: boolean): void {
  const mode = usePanelPrefs((s) => s.onSwitch);
  const front = useRef(inFront);
  useEffect(() => {
    front.current = inFront;
  }, [inFront]);
  const last = useRef<string | null | undefined>(undefined);
  const run = useRef(0);
  const kind = target?.kind;
  const path = target?.path;

  useEffect(() => {
    const key = kind && path ? `${kind}:${path}` : null;
    const before = last.current;
    last.current = key;
    if (mode === "keep" || !front.current || !kind || !path || key === before) return;
    const chat = useChat.getState();
    const current = chat.active ? chat.threads[chat.active] : undefined;

    if (mode === "new") {
      // The first page is where the chat began; an empty chat is new enough.
      if (before === undefined || (current && isEmptyThread(current))) return;
      chat.start({ open: true });
      return;
    }

    const mine = ++run.current;
    const binding = bindingOf({ kind, path }, useWorkspace.getState().notes);
    void (async () => {
      const found = await chat.ensure().threadFor(binding).catch(() => null);
      // Another page came to the front meanwhile: that one decides.
      if (mine !== run.current) return;
      const store = useChat.getState();
      if (found) {
        // The other chat is open with it: the page has its chat already.
        if (store.behind === found.id && chatIsOpen(otherChat(store.front))) return;
        if (!store.threads[found.id] && !store.saved[found.id]) useChat.setState((s) => ({ saved: { ...s.saved, [found.id]: found } }));
        if (store.active !== found.id) store.open(found.id);
        return;
      }
      // No chat for this page yet: an empty one is used, else a new one; it is tied with its first message.
      const open = store.active ? store.threads[store.active] : undefined;
      const id = open && isEmptyThread(open) ? open.id : store.start({ open: true });
      store.bindWhenSent(id, binding);
    })();
  }, [mode, kind, path]);
}
