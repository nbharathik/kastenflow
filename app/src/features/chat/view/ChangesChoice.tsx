// "Changes", in the model's panel: how what the chat writes reaches your
// notes. Ask first, Apply directly or Auto, remembered with the thread. The
// agent mode (Review everything, Autonomous agents) decides before this does,
// and the panel says so.

import { useAgentMode } from "../../agents/store";
import { isAgentProvider } from "../agents/names";
import { useChat } from "../store";
import type { ComposerThread } from "../thread";
import { WRITE_CHOICES, heldByMode, writeChoiceOf, writeLabel } from "../writes";

type Held = ReturnType<typeof heldByMode>;

/** What decides the thread's changes, and the words for it when it is not the default. A coding agent saves
 * through its own tools, so the thread's choice is not announced for it. */
export function useChanges(thread: ComposerThread, provider: string | undefined): { held: Held; label: string | null } {
  // Read so the words change with the mode.
  useAgentMode((s) => s.view);
  const held = heldByMode();
  return { held, label: provider && isAgentProvider(provider) && !held ? null : writeLabel(thread, held) };
}

const HELD = {
  review: "Review everything is on, so changes wait for you whatever is chosen here.",
  autonomous: "Autonomous agents are on, so changes are saved as the chat makes them.",
} as const;

const AGENT = {
  review: "Review everything is on: the agent's changes wait for you.",
  autonomous: "Autonomous agents are on: the agent's changes are saved.",
} as const;

export function ChangesChoice({ thread, held, agent }: { thread: ComposerThread; held: Held; agent: boolean }) {
  const choice = writeChoiceOf(thread);
  if (agent) return <p className="kasten-chat-agent-note">{held ? AGENT[held] : "A coding agent saves its changes in a session of its own. History lists it."}</p>;
  return (
    <div className="kasten-chat-changes">
      <p className="kasten-chat-menu-title" aria-hidden="true">
        Changes to your notes
      </p>
      {held && <p className="kasten-chat-agent-note">{HELD[held]}</p>}
      <div role="radiogroup" aria-label="Changes">
        {WRITE_CHOICES.map(({ choice: each, label, says }) => (
          <button key={each} type="button" role="radio" aria-label={label} aria-checked={choice === each} disabled={held !== null} onClick={() => useChat.getState().setWrites(thread.id, each)}>
            <span className="kasten-chat-model-provider">{label}</span>
            <small>{says}</small>
          </button>
        ))}
      </div>
    </div>
  );
}
