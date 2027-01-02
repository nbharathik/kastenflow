// How a chat's writes reach the vault, as the person chose it for the thread,
// in the words of the agents' modes (agents/policy.ts). "Ask first" holds
// every write as staged changes (and proposals) to decide on in the chat;
// "Balanced" applies small writes to the page or the deck being worked on when
// the turn ends and holds the rest; "Auto" makes them at once, each with its
// undo; "Look only" gives the model nothing that writes. The names the store
// and the saved chats use are older than these words: `auto` is Balanced and
// `direct` is Auto.
//
// The rule for all agents comes first: on Ask first every change waits, on
// Auto none does, and a locked note stays read-only whatever is chosen here
// (the core refuses it). Look only is the one choice no rule changes: such a
// chat has nothing to hold or to let through.

import type { AgentMode, AgentPolicyView } from "../../lib/vault/types";
import type { IconName } from "../../ui/Icon";
import { MODE_ICONS, MODE_NAMES } from "../agents/policy";
import { useAgentMode } from "../agents/store";
import type { Thread } from "./thread";

export type WriteChoice = "ask" | "direct" | "auto" | "look";

export const WRITE_CHOICES: readonly { choice: WriteChoice; label: string; icon: IconName; says: string }[] = [
  { choice: "ask", label: MODE_NAMES.review, icon: MODE_ICONS.review, says: "Every change waits for your OK." },
  { choice: "auto", label: MODE_NAMES.balanced, icon: MODE_ICONS.balanced, says: "Small changes to the page or slides you are on are saved. The rest waits for you." },
  { choice: "direct", label: MODE_NAMES.autonomous, icon: MODE_ICONS.autonomous, says: "Changes are saved as they are made, and each can be undone. Only big or risky ones wait." },
  { choice: "look", label: "Look only", icon: "eye", says: "It reads your notes and changes nothing." },
];

/** The thread's choice. */
export const writeChoiceOf = (thread: Pick<Thread, "direct" | "auto" | "look">): WriteChoice => (thread.look ? "look" : thread.auto ? "auto" : thread.direct ? "direct" : "ask");

/** What the thread's fields are for a choice. */
export const fieldsOf = (choice: WriteChoice): Required<Pick<Thread, "direct" | "auto" | "look">> => ({ direct: choice === "direct", auto: choice === "auto", look: choice === "look" });

/** What decides instead of the thread: the rule for all agents, or the one of a project. */
export interface Held {
  mode: Exclude<AgentMode, "balanced">;
  by: "all" | "project";
}

/** What the agents' rule says about this chat's writes, when it decides them. A
 * chat may write anywhere, so one project on Ask first holds the whole chat's. */
export function heldBy(view: AgentPolicyView | null): Held | null {
  if (view?.active === "review") return { mode: "review", by: "all" };
  if (Object.values(view?.projects ?? {}).includes("review")) return { mode: "review", by: "project" };
  return view?.active === "autonomous" ? { mode: "autonomous", by: "all" } : null;
}

/** The same, as it is now. */
export const heldByMode = (): Held["mode"] | null => heldBy(useAgentMode.getState().view)?.mode ?? null;
