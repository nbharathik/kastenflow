// What an empty thread shows: how to get an AI when there is none,
// else what the chat can do, with a few questions to start from.

import "./found.css";

import { useEffect, useRef } from "react";

import { Button } from "../../../ui/Button";
import { Chip } from "../../../ui/Chip";
import { Icon } from "../../../ui/Icon";
import { openProviders } from "../actions";
import type { Thread } from "../thread";
import { FoundHere, useFoundHere } from "./FoundHere";
import { useChatLinks } from "./links";

/** Nothing to answer with; `problem` when what is set up could not even be read. What is on this computer already is
 * offered first: one press, and the message box is ready. */
export function NoProvider({ problem, thread }: { problem: string | null; thread: string }) {
  const box = useRef<HTMLDivElement>(null);
  const chat = useRef<Element | null>(null);
  const { found, again } = useFoundHere(problem === null);
  useEffect(() => {
    chat.current = box.current?.closest(".kasten-chat") ?? null;
  }, []);
  const write = () => {
    // This view goes as soon as there is an AI, and the box can be written in only then: the chat around it was noted before.
    const around = chat.current;
    requestAnimationFrame(() => around?.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message"]')?.focus());
  };
  return (
    <div ref={box} className="kasten-chat-empty">
      <span className="kasten-chat-empty-icon" aria-hidden="true">
        <Icon name="chat" className="size-6" />
      </span>
      <h2>{problem ? "Your AI settings could not be read" : "Chat needs an AI"}</h2>
      <p>{problem ?? "Use Claude, ChatGPT, or a model that runs on this computer with Ollama or LM Studio. Keys stay in your system keychain, never in your notes."}</p>
      {problem === null && <FoundHere found={found} thread={thread} onUsed={write} again={again} />}
      <Button tone={problem !== null || found?.length === 0 ? "primary" : "secondary"} className="kasten-chat-add-ai" onClick={openProviders}>
        Add an AI
      </Button>
    </div>
  );
}

/** Questions to start from, for what the thread is grounded in. */
function suggestions(thread: Thread): string[] {
  const page = thread.context.find((c) => c.kind === "note");
  if (page) return [`Summarise “${page.label}” in five bullet points`, `Suggest tags and links for “${page.label}”`, `Make a card about the open questions in “${page.label}”`];
  const board = thread.context.find((c) => c.kind === "board");
  if (board) return [`What themes run through “${board.label}”?`, `Brainstorm five more ideas for “${board.label}”`, "Make a card about what is missing"];
  return ["What did I write about this week?", "Make a card about hotel ideas", "Brainstorm five ideas for my next project"];
}

export function Welcome({ thread, onPick }: { thread: Thread; onPick: (text: string) => void }) {
  const dock = useChatLinks().variant === "dock";
  return (
    <div className="kasten-chat-empty">
      {!dock && (
        <span className="kasten-chat-empty-icon" aria-hidden="true">
          <Icon name="chat" className="size-6" />
        </span>
      )}
      <h2>{dock ? "Ask about what is open" : "Ask about your notes"}</h2>
      <p>
        {dock
          ? "The chat reads the pages you have open, and follows as you open more. It can write pages, fill boards and make templates; everything it changes can be undone."
          : "Ground the chat in a page, a board, a tag view or search results with +\u00a0Context. It can create cards, fill boards and edit sections, and everything it changes can be undone."}
      </p>
      <div className="kasten-chat-suggestions" role="group" aria-label="Start with">
        {suggestions(thread).map((text) => (
          <Chip key={text} onClick={() => onPick(text)}>
            {text}
          </Chip>
        ))}
      </div>
    </div>
  );
}
