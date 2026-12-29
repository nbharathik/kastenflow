// "Changes", in the model's panel: how what the chat writes reaches your
// notes. Ask first, Apply directly, Auto or Look only, remembered with the
// thread. The agent mode (Review everything, Autonomous agents) decides before
// the first three, and the panel says so; no mode changes Look only.

import { useAgentMode } from "../../agents/store";
import { isAgentProvider } from "../agents/names";
import { useChat } from "../store";
import type { ComposerThread } from "../thread";
import { WRITE_CHOICES, heldByMode, writeChoiceOf, writeLabel } from "../writes";

type Held = ReturnType<typeof heldByMode>;

/** What decides the thread's changes, and the words for it when it is not the default. A coding agent saves
 * through its own tools, so of the thread's choices only Look only is announced for it. */
export function useChanges(thread: ComposerThread, provider: string | undefined): { held: Held; label: string | null } {
  // Read so the words change with the mode.
  useAgentMode((s) => s.view);
  const held = heldByMode();
  return { held, label: provider && isAgentProvider(provider) && !held && writeChoiceOf(thread) !== "look" ? null : writeLabel(thread, held) };
}

const HELD = {
  review: "Review everything is on, so changes wait for you whatever is chosen here.",
  autonomous: "Autonomous agents are on, so changes are saved as the chat makes them.",
} as const;

const AGENT = {
  review: "Review everything is on: the agent's changes wait for you.",
  autonomous: "Autonomous agents are on: the agent's changes are saved.",
} as const;

/** A coding agent writes through its own tools, or gets none that write. */
const AGENT_CHOICES = [
  { choice: "ask", label: "Can change notes", says: "In a session of its own, which History lists." },
  { choice: "look", label: "Look only", says: "The agent reads your notes and changes nothing." },
] as const;

export function ChangesChoice({ thread, held, agent }: { thread: ComposerThread; held: Held; agent: boolean }) {
  const now = writeChoiceOf(thread);
  const choice = agent && now !== "look" ? "ask" : now;
  // The mode decides how changes are made; whether this chat makes any stays the person's to say.
  const locked = !agent && held !== null && choice !== "look";
  return (
    <div className="kasten-chat-changes">
      <p className="kasten-chat-menu-title" aria-hidden="true">
        Changes to your notes
      </p>
      {held && choice !== "look" && <p className="kasten-chat-agent-note">{agent ? AGENT[held] : HELD[held]}</p>}
      <div role="radiogroup" aria-label="Changes">
        {(agent ? AGENT_CHOICES : WRITE_CHOICES).map(({ choice: each, label, says }) => (
          <button key={each} type="button" role="radio" aria-label={label} aria-checked={choice === each} aria-description={says} title={says} disabled={locked && each !== "look"} onClick={() => useChat.getState().setWrites(thread.id, each)}>
            <span className="kasten-chat-model-provider">{label}</span>
            {/* Said for the chosen one only, so all of them fit; the others say it to who points at them or listens. */}
            {choice === each && <small>{says}</small>}
          </button>
        ))}
      </div>
    </div>
  );
}
