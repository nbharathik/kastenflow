// The AI action that waits in the message box: its name, what it tells the AI
// when it is opened, and a way to change those words.

import { useEffect, useState } from "react";

import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { dropReady, type ReadyAction } from "../ready-action";

export function ReadyChip({ thread, action, onWords }: { thread: string; action: ReadyAction; /** Puts its words in the box, to be changed there. */ onWords(words: string): void }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [open]);
  return (
    <>
      <span className="kasten-chat-chip" data-kind="action">
        <span className="kasten-chat-chip-icon" aria-hidden="true">
          <Icon name="sparkle" className="size-3.5" />
        </span>
        <button type="button" className="kasten-chat-chip-toggle" aria-expanded={open} aria-label={`What “${action.title}” tells the AI`} onClick={() => setOpen(!open)}>
          <span className="kasten-chat-chip-label">{action.title}</span>
          <Icon name={open ? "chevron-up" : "chevron-down"} className="size-3" />
        </button>
        <button type="button" aria-label={`Remove ${action.title}`} onClick={() => dropReady(thread)}>
          <Icon name="close" className="size-3" />
        </button>
      </span>
      {open && (
        <div className="kasten-chat-ready" role="group" aria-label={`What “${action.title}” tells the AI`}>
          <p>{action.words}</p>
          <Button
            size="sm"
            icon="edit"
            onClick={() => {
              dropReady(thread);
              onWords(action.words);
            }}
          >
            Change these words
          </Button>
        </div>
      )}
    </>
  );
}
