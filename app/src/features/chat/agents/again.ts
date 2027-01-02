// "Allow for this chat": a coding agent that asks for the very same thing again
// (the same tool with the same command, file or page, which the card shows
// whole) gets the answer the person gave before. It holds for the chat it was
// said in and until the app closes: it is written nowhere, and the agent is
// never told of a rule, only answered each time it asks.

import { onOtherVault } from "../other-vault";
import type { ChatEvent } from "../types";
import { answerApproval } from "./client";
import type { Approval } from "./types";

const allowed = new Map<string, Set<string>>();

const keyOf = ({ tool, detail }: Approval) => `${tool}\u0000${detail}`;

/** From now on `ask` is allowed in `chat` whenever it comes again. */
export function allowAgain(chat: string, ask: Approval): void {
  const known = allowed.get(chat) ?? new Set<string>();
  known.add(keyOf(ask));
  allowed.set(chat, known);
}

/** Answers a question that was allowed for its chat; any other waits on its card. */
export function answerAgain({ chat, kind, approval }: ChatEvent): void {
  if (kind !== "approval" || approval?.state !== "asking" || !allowed.get(chat)?.has(keyOf(approval))) return;
  // One that does not go through leaves the card, which can still be answered by hand.
  void answerApproval(chat, approval.id, true).catch(() => {});
}

onOtherVault(() => allowed.clear());
