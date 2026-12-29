// A chat's header, one calm row: its name, which opens the list of chats right
// under it, and "…" for what is done with the chat. The window's chat also has
// a new chat, its other forms and folding here.

import "../../pages/page/popups.css";

import { useRef, useState } from "react";

import { Icon, type IconName } from "../../../ui/Icon";
import { Popup } from "../../pages/page/Popup";
import { focusIsLost } from "../../../ui/place";
import { useWorkspace } from "../../workspace/store";
import { bindingTitle } from "../binding/target";
import { focusComposer } from "../focus";
import type { ChatFrameActions } from "../frame";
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
  // This header goes with the chat that was left, and its button with it: the next chat is there to be written in.
  const chosen = () => {
    setListed(false);
    requestAnimationFrame(() => focusIsLost() && focusComposer());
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
        <ChatOptions thread={thread} moves={frame?.moves} onRename={() => setRenaming(true)} />
        {/* One button for both ways, so the keyboard stays on it as the chat changes its form. */}
        {frame?.side ? <HeadButton icon="panel" label="Open at the side" onClick={frame.side} /> : frame?.popup && <HeadButton icon="glance" label="Open as a pop-up" onClick={frame.popup} />}
        {frame && <HeadButton icon="expand" label="Open in the Chat view" onClick={frame.full} />}
        {frame && <HeadButton icon="minus" label="Fold the chat" onClick={frame.fold} />}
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
