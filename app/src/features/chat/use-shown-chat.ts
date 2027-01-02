// What the window's two chats have in common, whichever frame they stand in
// (MiniChat.tsx, MainChat.tsx): the conversation each shows, about what is in
// front of the person. A new chat starts with the page in front alone; its chip
// follows the focused pane while "Follow active page" is on, and anything
// pinned or added stays.

import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from "react";

import { useBoards } from "../boards/store";
import { useWorkspace } from "../workspace/store";
import { followChip } from "./binding/target";
import { useSwitchMode } from "./binding/use-switch-mode";
import { foldChat, giveUpBox, leaveChat } from "./focus";
import { openChat, type ChatFrameActions } from "./frame";
import { bringToFront, foldBoth, otherChat, setChatOpen, type ChatForm } from "./front";
import { hasNoProvider } from "./no-provider";
import { activePlace, useActiveTarget } from "./open-pages";
import { usePanelPrefs } from "./panel-prefs";
import { usePanels } from "./panels/state";
import { useSelectionContext } from "./selection/use-selection";
import { useChat } from "./store";
import { shownIn } from "./store-shown";
import { following } from "./thread";
import { useChatSetup } from "./view/Conversation";

/** The thread that the chat `form` shows, null until it has one; its frame is `box`. One that is `closing` begins no new one. */
export function useShownChat(form: ChatForm, box: RefObject<HTMLElement | null>, closing = false): string | null {
  useChatSetup();
  const id = useChat((s) => shownIn(s, form));
  const follows = useChat((s) => (id && s.threads[id] ? following(s.threads[id]) : true));
  const inFront = useChat((s) => s.front === form);
  const none = useChat((s) => hasNoProvider(s.providers));

  // There is always a thread to write in.
  useLayoutEffect(() => {
    if (!closing && !shownIn(useChat.getState(), form)) useChat.getState().start({ open: true, in: form });
  }, [id, form, closing]);

  // What is in front (a page, deck, whiteboard, diagram or document) is the thread's chip, while it follows.
  // A tab with none of those (Settings, Trash) leaves the chip as it was.
  const target = useActiveTarget();
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const chip = useMemo(() => followChip(target, notes, boards), [target, notes, boards]);
  const chipId = chip ? `${chip.kind}\u0000${chip.ref.join("\u0000")}\u0000${chip.label}` : "";
  const hasTarget = target !== null;
  useEffect(() => {
    if (!id || !follows || !hasTarget) return;
    // A target whose chip cannot be made yet (a page the list does not have) takes the old chip away rather than leave it standing for something else.
    useChat.getState().followPage(id, chip);
    // The chip is made from the target's path and title only.
  }, [id, follows, chipId, hasTarget]);
  // The settings "When I switch pages": the page's own chat, or a new one for each page.
  useSwitchMode(target, inFront);
  // Selected text becomes a chip (Settings → "Selected text").
  useSelectionContext(id);

  // The Chat view has the conversation of the chat used last in it: both make way.
  const inView = useWorkspace((s) => activePlace(s)?.view === "chat");
  useEffect(() => {
    if (inView) foldBoth();
  }, [inView]);

  // With no AI set up there is no box for the cursor to go to.
  const mounted = id !== null;
  useEffect(() => {
    if (none && box.current) giveUpBox(box.current);
  }, [none, mounted, box]);
  return id;
}

/** What each chat's header can do, for the thread it shows. */
export function useFrameActions(form: ChatForm, id: string | null): Pick<ChatFrameActions, "form" | "fold" | "move" | "full"> {
  const both = usePanelPrefs((s) => s.button);
  return useMemo(
    () => ({
      form,
      fold: () => foldChat(form),
      ...(both
        ? {
            move: () => {
              bringToFront(form);
              useChat.getState().handOver();
              setChatOpen(form, false);
              openChat({ form: otherChat(form) });
            },
          }
        : {}),
      full: () => {
        if (id) useChat.getState().open(id);
        leaveChat();
        useWorkspace.getState().go({ view: "chat" }, "tab");
        foldBoth();
      },
    }),
    [form, id, both],
  );
}

/** A press in a chat, or the cursor in it, brings it to the front. */
export const usesOf = (form: ChatForm) => {
  const use = () => bringToFront(form);
  return { onPointerDownCapture: use, onFocusCapture: use, onClickCapture: use };
};

/** A page's own AI panel was opened beside the page: `make` makes way for it. `first` is the first one, which is not measured yet. */
export function useMakeWay(make: (first: boolean) => void): void {
  const panels = usePanels((s) => s.list.length);
  const had = useRef(panels);
  // Folded, the chat hears nothing: panels opened meanwhile are not new ones as it comes back, or it would fold again at once.
  useEffect(() => {
    had.current = usePanels.getState().list.length;
  }, []);
  const latest = useRef(make);
  useEffect(() => {
    latest.current = make;
  });
  useEffect(() => {
    const [more, first] = [panels > had.current, had.current === 0];
    had.current = panels;
    if (more) latest.current(first);
  }, [panels]);
}

/** Whether something over or in the chat has Esc for itself: a menu, a list of choices, a dialog. */
const escapeIsTaken = (chat: Element) => document.querySelector('[aria-modal="true"], [role="menu"]') !== null || chat.querySelector('[role="listbox"], [role="dialog"]') !== null;

/** Esc in a chat that stands over the page: the first stops the answer, the next folds it. */
export function useFoldWithEscape(chat: RefObject<HTMLElement | null>, id: string | null, form: ChatForm, on = true): void {
  useEffect(() => {
    if (!on || !id) return;
    const onKey = (event: KeyboardEvent) => {
      const el = chat.current;
      if (event.key !== "Escape" || event.defaultPrevented || event.isComposing || !el || !(event.target instanceof Node) || !el.contains(event.target) || escapeIsTaken(el)) return;
      event.preventDefault();
      const thread = useChat.getState().threads[id];
      if (thread?.streaming) {
        if (!thread.stopping) void useChat.getState().stop(id);
      } else foldChat(form);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [chat, id, form, on]);
}
