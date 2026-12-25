// What an empty chat shows: how to set up an AI when there is none, else a few
// useful starts for what it is about.

import { useShell } from "../../../lib/store";
import { Chip } from "../../../ui/Chip";
import { Icon } from "../../../ui/Icon";
import { useWorkspace } from "../../workspace/store";
import { openProviders } from "../actions";
import { usePanelPrefs } from "../panel-prefs";
import type { Thread } from "../thread";
import { useChatLinks } from "./links";

/** Takes the AI button out of the window, for who wants no AI, with a way back. */
function hideButton(): void {
  const { set } = usePanelPrefs.getState();
  set({ button: false });
  useShell.getState().toggleChat(false);
  useWorkspace.getState().toast("The AI button is hidden", {
    label: "Undo",
    run: () => {
      set({ button: true });
      useShell.getState().toggleChat(true);
      return true;
    },
  });
}

/** No AI to answer; `problem` when the providers could not even be read. `framed` in the window's own chat, which its button opens. */
export function NoProvider({ problem, framed = false }: { problem: string | null; framed?: boolean }) {
  const button = usePanelPrefs((s) => s.button);
  return (
    <div className="kasten-chat-empty">
      <h2>{problem ? "The AI providers could not be read" : "Choose an AI to chat with"}</h2>
      <p>{problem ?? "Use an API key, a server of your own, or your ChatGPT plan."}</p>
      <button type="button" className="kasten-chat-primary" onClick={openProviders}>
        Set up AI
      </button>
      <p className="kasten-chat-empty-note">Your notes stay in your folder. Only what a question needs goes to the AI you choose, and keys stay in the system keychain.</p>
      {framed && button && (
        <button type="button" className="kasten-chat-empty-quiet" onClick={hideButton}>
          Hide this button
        </button>
      )}
    </div>
  );
}

interface Start {
  label: string;
  /** What it says to the chat. */
  text: string;
  /** Not sent at once: the person finishes the sentence. */
  fill?: boolean;
}

/** Starts for what the thread is grounded in. */
function starts(thread: Pick<Thread, "context">): Start[] {
  const about = (kind: string) => thread.context.some((c) => c.kind === kind);
  if (about("note"))
    return [
      { label: "Summarise this page", text: "Summarise this page in a few short points." },
      { label: "Tighten the writing", text: "Tighten the writing on this page. Keep its meaning and my voice." },
      { label: "Find related notes", text: "Find notes related to this page, and say in a few words how each one is." },
      { label: "Make a block", text: "Make a block on this page that ", fill: true },
    ];
  if (about("board"))
    return [
      { label: "Find the themes", text: "What themes run through this whiteboard?" },
      { label: "Suggest more ideas", text: "Suggest five more ideas for this whiteboard." },
      { label: "Say what is missing", text: "What is missing from this whiteboard?" },
    ];
  if (about("deck"))
    return [
      { label: "Check the story", text: "Read this presentation and say where its story is hard to follow." },
      { label: "Shorten the slides", text: "Which slides say too much? Suggest shorter words for them." },
      { label: "Add a slide", text: "Add a slide about ", fill: true },
    ];
  return [
    { label: "Look back on the week", text: "What did I write about this week?" },
    { label: "Find open questions", text: "Which open questions do my recent notes leave?" },
    { label: "Make a card", text: "Make a card about ", fill: true },
  ];
}

export function Welcome({ thread, onPick }: { thread: Pick<Thread, "context">; onPick: (text: string, send?: boolean) => void }) {
  const dock = useChatLinks().variant === "dock";
  return (
    <div className="kasten-chat-empty">
      {!dock && (
        <span className="kasten-chat-empty-icon" aria-hidden="true">
          <Icon name="chat" className="size-6" />
        </span>
      )}
      <h2>{dock ? "Ask about what is open" : "Ask about your notes"}</h2>
      <div className="kasten-chat-suggestions" role="group" aria-label="Start with">
        {starts(thread).map(({ label, text, fill }) => (
          <Chip key={label} onClick={() => onPick(text, !fill)}>
            {label}
          </Chip>
        ))}
      </div>
    </div>
  );
}
