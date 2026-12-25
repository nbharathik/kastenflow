// Deciding on proposals: the vault call, the toast, refreshing the notes and
// the queue, and letting a decided card leave with a short animation. A
// failed decision leaves the card in place with the reason on it. A plan is
// never accepted from here, alone or with others: it opens to be looked through.

import { useCallback, useEffect, useRef, useState } from "react";

import type { Proposal } from "../../lib/vault/types";
import { isPlan, lookAtPlan } from "../organise/proposal";
import { useWorkspace } from "../workspace/store";
import type { SessionGroup } from "./group";
import type { DiffMode } from "./DiffView";
import { message, useReview } from "./store";
import { count, proposalLine } from "./words";

export type Verb = "accept" | "reject";

export interface CardState {
  /** The decision under way. */
  busy?: Verb;
  /** The last decision that failed, and why. */
  failed?: { verb: Verb; reason: string };
}

/** How long a decided card is drawn while it fades (review.css `.kr-leave`: the base length, and a frame or two). */
export const LEAVE_MS = 180;

/** What can be accepted as it stands: a plan is looked through first. */
export const withoutPlans = (proposals: readonly Proposal[]): Proposal[] => proposals.filter((p) => !isPlan(p));

const past = (verb: Verb) => (verb === "accept" ? "Accepted" : "Rejected");

export function useDecisions() {
  const [states, setStates] = useState<Record<string, CardState>>({});
  /** Decided proposals still folding away, drawn even after the queue drops them. */
  const [leaving, setLeaving] = useState<Proposal[]>([]);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, []);

  const patch = useCallback((id: string, state: CardState | null) => {
    setStates((all) => {
      const next = { ...all };
      if (state) next[id] = state;
      else delete next[id];
      return next;
    });
  }, []);

  /** Accepts or rejects one proposal; true when it went through. `quiet`
   * leaves the toast and the note list to the caller (bulk decisions). `body`
   * accepts a text change with only the hunks the person kept (the chat's cards).
   * Accepting a plan opens it instead, and it stays in the queue until its changes are made. */
  const decide = useCallback(
    async (p: Proposal, verb: Verb, quiet = false, body?: string): Promise<boolean> => {
      const { client, toast, refresh } = useWorkspace.getState();
      if (!client) return false;
      if (verb === "accept" && isPlan(p)) {
        if (!quiet) lookAtPlan(p);
        return false;
      }
      patch(p.id, { busy: verb });
      try {
        if (verb === "accept") await (body === undefined ? client.acceptProposal(p.id) : client.acceptProposalHunks(p.id, body));
        else await client.rejectProposal(p.id);
      } catch (err) {
        patch(p.id, { failed: { verb, reason: message(err) } });
        void useReview.getState().refresh();
        return false;
      }
      // Off the queue at once, so the badge follows; the card stays drawn
      // (and its buttons off) while it folds away.
      useReview.getState().drop(p.id);
      void useReview.getState().refresh();
      setLeaving((list) => [...list, p]);
      if (!quiet) {
        toast(`${past(verb)} ${proposalLine(p)}`);
        void refresh();
      }
      const timer = setTimeout(() => {
        timers.current.delete(timer);
        setLeaving((list) => list.filter((l) => l.id !== p.id));
        patch(p.id, null);
      }, LEAVE_MS);
      timers.current.add(timer);
      return true;
    },
    [patch],
  );

  /** Decides every waiting proposal of one session, oldest first. Each is
   * its own commit; one that fails keeps its card and the rest go on. Plans
   * are left out of accepting: they wait to be looked through. */
  const decideAll = useCallback(
    async (group: SessionGroup, verb: Verb) => {
      const { toast, refresh } = useWorkspace.getState();
      const waiting = verb === "accept" ? withoutPlans(group.proposals) : group.proposals;
      if (waiting.length === 0) return;
      const plans = group.proposals.length - waiting.length;
      const rest = plans > 0 ? `. ${count(plans, "plan")} still ${plans === 1 ? "waits" : "wait"} for you to look at` : "";
      let done = 0;
      for (const p of waiting) if (await decide(p, verb, true)) done++;
      void refresh();
      const all = count(waiting.length, "proposal");
      toast(`${done === waiting.length ? `${past(verb)} ${all} from ${group.client}` : `${past(verb)} ${done} of ${all} from ${group.client}; the others say why`}${rest}`);
    },
    [decide],
  );

  return { states, leaving, decide, decideAll };
}

const MODE_KEY = "kasten.review.diff";

/** How a text change is drawn: as the page itself, or as lines side by side or unified. */
export type ChangeMode = "page" | DiffMode;

/** How text changes are drawn, remembered in this browser. */
export function useDiffMode(): [ChangeMode, (mode: ChangeMode) => void] {
  const [mode, setMode] = useState<ChangeMode>(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      return saved === "unified" || saved === "split" ? saved : "page";
    } catch {
      return "page";
    }
  });
  const choose = useCallback((next: ChangeMode) => {
    setMode(next);
    try {
      localStorage.setItem(MODE_KEY, next);
    } catch {
      // A preference; losing it is fine.
    }
  }, []);
  return [mode, choose];
}
