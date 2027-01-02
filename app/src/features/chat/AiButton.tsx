// The round AI button at the lower right of the pages: it opens the mini chat
// and folds it again. It says when that chat works, has an answer or needs the
// person, and for a moment what the answer that just came begins with. Where
// it is not in sight is in round-button.ts; it moves up over a bar that stands
// in its corner.

import "../pages/editor/styles/tokens.css";
import "./ai-button.css";

import { useEffect, useRef, useState } from "react";

import { useShell } from "../../lib/store";
import { useChatBackground } from "../../shell/chat-background";
import { Icon } from "../../ui/Icon";
import { keyTitle } from "../shortcuts/store";
import { useButtonSpot } from "./button-spot";
import { foldChat } from "./focus";
import { openChat } from "./frame";
import { useFront } from "./front";
import { useRoundButton } from "./round-button";
import { useUnread } from "./unread";

/** How long the beginning of a new answer shows beside the button. */
const GLANCE_MS = 8000;

interface Ready {
  id: string;
  words: string;
}

/** The mini chat that finished while it was folded, for a moment, with the first words of its answer. */
function useReady(open: boolean): [Ready | null, () => void] {
  const unseen = useUnread((s) => s.unseen);
  const known = useRef(unseen);
  const [ready, setReady] = useState<Ready | null>(null);
  useEffect(() => {
    const { id } = useUnread.getState().chats.popup;
    const fresh = id !== null && unseen[id] === "done" && known.current[id] !== "done";
    known.current = unseen;
    if (!fresh) return;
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

/** `warm` fetches the chat's code ahead of the press. */
export function AiButton({ warm }: { warm: () => void }) {
  return useRoundButton() ? <Shown warm={warm} /> : null;
}

function Shown({ warm }: { warm: () => void }) {
  const open = useShell((s) => s.miniOpen);
  const { badge, describe } = useChatBackground("popup");
  // The chat's key opens the one used last.
  const keys = useFront((s) => s.front === "popup") ? "chat-dock" : null;
  const [ready, seen] = useReady(open);
  const up = useButtonSpot(true);
  const ask = () => {
    seen();
    openChat({ form: "popup" });
  };
  const label = open ? "Fold the chat" : "Ask AI";
  const title = open || !describe ? label : `${label}. ${describe}`;
  return (
    <div className="kasten-ai-corner" style={up ? { transform: `translateY(${-up}px)` } : undefined}>
      {ready && (
        <button type="button" className="kasten-ai-ready" onClick={ask}>
          <span>{ready.words}</span>
        </button>
      )}
      <button
        type="button"
        className="kasten-ai-button"
        aria-label={label}
        aria-expanded={open}
        aria-description={open ? undefined : describe}
        title={keys ? keyTitle(title, keys) : title}
        onPointerEnter={warm}
        onFocus={warm}
        // The caret and what is selected stay in the page until the chat has the cursor.
        onPointerDown={(event) => event.preventDefault()}
        onClick={() => (open ? foldChat("popup") : ask())}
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
}
