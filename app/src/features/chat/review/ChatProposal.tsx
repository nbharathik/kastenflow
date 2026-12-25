// One proposal as a card in the conversation: the Review view's own card
// (ProposalCard, with its deck and diagram drawings), and what the chat adds
// to it: a text change with several changes is kept or undone one by one, a
// proposal whose page changed since the agent read it says so and offers to
// ask again instead of applying, and "Open in Review" for the full queue.
// Deciding here is the same call as in Review (same core op, same undo).

import { useMemo, useState, type ReactNode } from "react";

import type { Proposal } from "../../../lib/vault/types";
import { ProposalCard } from "../../review/ProposalCard";
import type { CardState, Verb } from "../../review/decide";
import { BUTTON, PRIMARY } from "../../review/ui";
import { useWorkspace } from "../../workspace/store";
import { textChanges, textWith } from "../../changes/text-changes";
import { showSuggestion } from "../../suggestions/store";
import { HunkList } from "./HunkList";
import { isTextChange, useStale } from "./stale";
import { Words } from "../../../ui/Words";

interface Props {
  proposal: Proposal;
  state: CardState;
  /** Accepts or rejects; `body` accepts a text change with only the changes kept. */
  onDecide(p: Proposal, verb: Verb, body?: string): void;
  /** Rejects the stale proposal and asks the agent to make the change again. */
  onRedo(p: Proposal): void;
}

const NO_STEP = () => {};

export function ChatProposal({ proposal: p, state, onDecide, onRedo }: Props) {
  const notes = useWorkspace((s) => s.notes);
  const openPath = useWorkspace((s) => s.openPath);
  const stale = useStale(p, state.failed?.reason);
  const text = isTextChange(p) ? p : null;
  const [before, after] = [text?.before ?? "", text?.after ?? ""];
  const whole = useMemo(() => textChanges(before, after), [before, after]);
  const changes = whole.changes;
  const many = changes.length > 1;
  const [undone, setUndone] = useState<ReadonlySet<number>>(() => new Set());
  const busy = Boolean(state.busy);
  const all = undone.size === changes.length;
  const mixed = undone.size > 0 && !all;

  const choose = (index: number, keep: boolean) =>
    setUndone((now) => {
      const next = new Set(now);
      if (keep) next.delete(index);
      else next.add(index);
      return next;
    });

  /** What the card's own keys and buttons do: a stale change is never accepted, and the changes chosen are what is kept. */
  const decide = (verb: Verb) => {
    if (verb === "accept" && stale) return;
    if (verb === "accept" && many && all) return onDecide(p, "reject");
    if (verb === "accept" && many && mixed) return onDecide(p, "accept", textWith(whole, (change) => !undone.has(changes.indexOf(change))));
    onDecide(p, verb);
  };

  const review = (
    <span className="kc-open-review">
      {text && (
        <button type="button" className={BUTTON} onClick={() => showSuggestion(p.id, text.target.path)}>
          Show in the page
        </button>
      )}
      <button type="button" className={BUTTON} onClick={() => useWorkspace.getState().go({ view: "review" })}>
        Open in Review
      </button>
    </span>
  );

  let footer: ReactNode;
  if (stale) {
    footer = (
      <>
        <p className="kc-stale" role="status">
          This page changed since the agent read it.
        </p>
        <button type="button" className={PRIMARY} disabled={busy} onClick={() => onRedo(p)}>
          Ask the agent to redo
        </button>
        <button type="button" className={BUTTON} disabled={busy} onClick={() => onDecide(p, "reject")}>
          <Words room="Rejecting…">{state.busy === "reject" ? "Rejecting…" : "Reject"}</Words>
        </button>
        {review}
      </>
    );
  } else if (many) {
    const primary = undone.size === 0 ? "Keep all" : all ? "Undo all" : `Keep ${changes.length - undone.size} of ${changes.length}`;
    footer = (
      <>
        <button type="button" className={PRIMARY} disabled={busy} onClick={() => decide("accept")}>
          {state.busy === "accept" ? "Keeping…" : primary}
        </button>
        {mixed && (
          <button type="button" className={BUTTON} disabled={busy} onClick={() => onDecide(p, "accept")}>
            Keep all
          </button>
        )}
        {!all && (
          <button type="button" className={BUTTON} disabled={busy} onClick={() => onDecide(p, "reject")}>
            <Words room="Undoing…">{state.busy === "reject" ? "Undoing…" : "Undo all"}</Words>
          </button>
        )}
        {review}
      </>
    );
  } else {
    footer = (
      <>
        <button type="button" className={PRIMARY} disabled={busy} onClick={() => decide("accept")}>
          <Words room="Accepting…">{state.busy === "accept" ? "Accepting…" : "Accept"}</Words>
        </button>
        <button type="button" className={BUTTON} disabled={busy} onClick={() => decide("reject")}>
          <Words room="Rejecting…">{state.busy === "reject" ? "Rejecting…" : "Reject"}</Words>
        </button>
        {review}
      </>
    );
  }

  return (
    <div className="kc-proposal">
      <ProposalCard
        proposal={p}
        state={state}
        mode="page"
        note={p.target ? notes.find((n) => n.path === p.target!.path) : undefined}
        onDecide={decide}
        onOpen={openPath}
        onStep={NO_STEP}
        change={many && !stale ? <HunkList path={p.target!.path} all={whole} undone={undone} disabled={busy} label={`Changes to ${p.target?.title ?? "the page"}`} onChoose={choose} /> : undefined}
        footer={footer}
      />
    </div>
  );
}
