// A chat's header, one calm row: its name, which opens the list of chats right
// under it, and "…" for what is done with the chat. Each of the window's two
// chats also has a new chat here, a larger place for it, and its way out.

import "../../pages/page/popups.css";

import { useRef, useState } from "react";

import { Icon, type IconName } from "../../../ui/Icon";
import { Popup } from "../../pages/page/Popup";
import { focusIsLost } from "../../../ui/place";
import { useWorkspace } from "../../workspace/store";
import { bindingTitle } from "../binding/target";
import { focusComposer } from "../focus";
import { openChat, type ChatFrameActions } from "../frame";
import { otherChat, useFront } from "../front";
import { useChat } from "../store";
import { isEmptyThread, threadTitle, type Thread } from "../thread";
import { ChatList } from "./ChatList";
import { ChatOptions } from "./ChatOptions";
import { NameField } from "./NameField";
import { newChat } from "./new-chat";

export function ChatHead({ thread, frame }: { thread: Thread; frame?: ChatFrameActions }) {
  const [listed, setListed] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const title = threadTitle(thread);
  const tied = useWorkspace((s) => (thread.bound ? bindingTitle(thread.bound, s.notes) : ""));
  const named = (next: string | null) => {
    setRenaming(false);
    if (next !== null) useChat.getState().rename(thread.id, next);
    // The field had the focus and is gone: it goes to the name, unless it was taken elsewhere.
    requestAnimationFrame(() => document.activeElement === document.body && button.current?.focus());
  };
  // This header goes with the chat that was left, and its button with it: the next chat is there to be written in. One that the window's
  // other chat shows came to the front there.
  const chosen = () => {
    const elsewhere = frame && useFront.getState().front !== frame.form ? otherChat(frame.form) : null;
    setListed(false);
    requestAnimationFrame(() => {
      if (elsewhere) openChat({ form: elsewhere });
      else if (focusIsLost()) focusComposer();
    });
  };
  const name = (
    <button
      ref={button}
      type="button"
      className="kasten-chat-name"
      aria-haspopup="dialog"
      aria-expanded={listed}
      title={tied ? `${title}\nTied to ${tied}` : title}
      onClick={() => setListed((was) => !was)}
    >
      <span className="kasten-chat-title">{title}</span>
      <Icon name="chevron-down" className="size-3.5" />
    </button>
  );
  return (
    <>
      <header className="kasten-chat-head is-calm" {...frame?.grip}>
        {/* A chat with a name of its own, or its first question, starts from that; a new one from nothing. */}
        <div className="kasten-chat-name-box">{renaming ? <NameField name={thread.title ?? (isEmptyThread(thread) ? "" : title)} onDone={named} /> : frame ? name : <h1>{name}</h1>}</div>
        {frame && <HeadButton icon="compose" label="New chat" disabled={isEmptyThread(thread)} onClick={newChat} />}
        <ChatOptions thread={thread} frame={frame} onRename={() => setRenaming(true)} />
        {/* The next larger place in sight, the others in "…". */}
        {frame?.form === "popup" && frame.move && <HeadButton icon="panel" label="Open at the side" onClick={frame.move} />}
        {frame?.form === "side" && <HeadButton icon="expand" label="Open in the Chat view" onClick={frame.full} />}
        {frame && (frame.form === "popup" ? <HeadButton icon="minus" label="Fold the chat" onClick={frame.fold} /> : <HeadButton icon="close" label="Close the chat" onClick={frame.fold} />)}
      </header>
      {/* Beside the header, not in it: a press in the list is no drag of the chat. */}
      {listed && (
        <Popup label="Chats" className="kasten-chat-list-panel" anchor={button} onClose={() => setListed(false)}>
          <ChatList active={thread.id} onDone={chosen} />
        </Popup>
      )}
    </>
  );
}

function HeadButton({ icon, label, disabled, onClick }: { icon: IconName; label: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button type="button" className="kasten-chat-icon-button" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
      <Icon name={icon} className="size-4" />
    </button>
  );
}
