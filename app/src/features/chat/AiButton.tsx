// The round AI button at the lower right: it opens the chat over the page and
// folds it again. It says when an answer is being written and how many
// finished or need you, and for a moment what the answer that just came
// begins with. It steps aside where it would be in the way: in a deck and in
// front of the Chat view, which have the chat in them, beside a chat at the
// side or a page's own AI panel, over a web page, while something is presented and in focus mode;
// and it moves up over a bar that stands in its corner.

import "../pages/editor/styles/tokens.css";
import "./ai-button.css";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { useShell } from "../../lib/store";
import { useChatBackground } from "../../shell/chat-background";
import { Icon } from "../../ui/Icon";
import { useShowing } from "../browser/show";
import { keyTitle } from "../shortcuts/store";
import { useWorkspace } from "../workspace/store";
import { foldChat } from "./focus";
import { openChat, useFrame } from "./frame";
import { activePlace } from "./open-pages";
import { usePanelPrefs } from "./panel-prefs";
import { usePanels } from "./panels/state";
import { useButtonSpot } from "./button-spot";
import { useUnread } from "./unread";
import { useWebInView } from "../browser/web-in-view";

/** How long the beginning of a new answer shows beside the button. */
const GLANCE_MS = 8000;

interface Ready {
  id: string;
  words: string;
}

/** The chat that finished last while nobody looked, for a moment, with the first words of its answer. */
function useReady(open: boolean): [Ready | null, () => void] {
  const unseen = useUnread((s) => s.unseen);
  const known = useRef(unseen);
  const [ready, setReady] = useState<Ready | null>(null);
  useEffect(() => {
    const id = Object.keys(unseen).find((one) => unseen[one] === "done" && known.current[one] !== "done");
    known.current = unseen;
    if (!id) return;
    let live = true;
    void Promise.all([import("./store"), import("./thread"), import("./markdown/plain")]).then(([{ useChat }, { answerText }, { plainText }]) => {
      const last = useChat.getState().threads[id]?.messages.at(-1);
      const words = last?.role === "assistant" ? plainText(answerText(last)).replace(/\s+/g, " ").trim() : "";
      if (live && words) setReady({ id, words: words.slice(0, 160) });
    });
    return () => {
      live = false;
    };
  }, [unseen]);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => setReady(null), GLANCE_MS);
    return () => clearTimeout(timer);
  }, [ready]);
  // Seen meanwhile, or the chat is open: there is nothing to tell.
  const shown = ready && !open && unseen[ready.id] ? ready : null;
  return [shown, () => setReady(null)];
}

export function AiButton({ open, warm }: { open: boolean; warm: () => void }) {
  const on = usePanelPrefs((s) => s.button);
  const web = useWebInView();
  // Without this button, the one at the top right keeps the count.
  return on && !web ? <Shown open={open} warm={warm} /> : null;
}

/** What the pages have for themselves, beside the side stack and the AI panels; null where a test has no window round it, undefined at first. */
function usePagesRoom(): Element | null | undefined {
  const [room, setRoom] = useState<Element | null>();
  useLayoutEffect(() => {
    setRoom(document.querySelector("[data-peek-room]"));
  }, []);
  return room;
}

function Shown({ open, warm }: { open: boolean; warm: () => void }) {
  const room = usePagesRoom();
  // A chat at the side, or over the whole foot of a very narrow window, has a button of its own to fold it, and this one would stand on its Send.
  const fills = useFrame((s) => s.form === "side" || s.sheet);
  const focusMode = useShell((s) => s.focusMode);
  const presenting = useShowing((s) => s.count > 0);
  const view = useWorkspace((s) => activePlace(s)?.view);
  const deck = useWorkspace((s) => activePlace(s)?.view === "slides" && Boolean(activePlace(s)?.path));
  // A page's own AI panel has its box right there.
  const panel = usePanels((s) => s.list.length > 0);
  const { badge, describe } = useChatBackground();
  const [ready, seen] = useReady(open);
  const away = focusMode || presenting || view === "chat" || (open ? fills : deck || panel);
  const up = useButtonSpot(!away);
  if (away || room === undefined) return null;
  const corner = (
    <div className="kasten-ai-corner" style={up ? { transform: `translateY(${-up}px)` } : undefined}>
      {ready && (
        <button
          type="button"
          className="kasten-ai-ready"
          onClick={() => {
            seen();
            void import("./store").then(({ useChat }) => {
              useChat.getState().open(ready.id);
              openChat();
            });
          }}
        >
          <span>{ready.words}</span>
        </button>
      )}
      <button
        type="button"
        className="kasten-ai-button"
        aria-label={open ? "Fold the chat" : "Ask AI"}
        aria-expanded={open}
        aria-description={open ? undefined : describe}
        title={keyTitle(open ? "Fold the chat" : describe ? `Ask AI. ${describe}` : "Ask AI", "chat-dock")}
        onPointerEnter={warm}
        onFocus={warm}
        // The caret and what is selected stay in the page until the chat has the cursor.
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => {
          seen();
          if (open) foldChat();
          else openChat();
        }}
      >
        <Icon name={open ? "chevron-down" : "sparkle"} className="size-4" />
        {badge && !open && (
          <span className="ui-icon-badge" data-kind={badge.kind} aria-hidden="true">
            {badge.kind === "count" ? (badge.count > 9 ? "9+" : badge.count) : null}
          </span>
        )}
      </button>
    </div>
  );
  return room ? createPortal(corner, room) : corner;
}
