import "./review.css";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { FlipList } from "../../lib/FlipList";
import { freeKey, inFocusedPane, modalOpen } from "../../lib/keys";
import type { Proposal } from "../../lib/vault/types";
import { showAgent } from "../agents/show";
import { ModeButton } from "../agents/ModeButton";
import { waitWords } from "../agents/policy";
import { useAgentMode } from "../agents/store";
import { titleOf } from "../workspace/names";
import { useWorkspace } from "../workspace/store";
import { useDecisions, useDiffMode, withoutPlans, type CardState, type Verb } from "./decide";
import { bySession, oldestFirst, type SessionGroup } from "./group";
import { ProposalCard } from "./ProposalCard";
import { useReview, useReviewPolling } from "./store";
import { Segmented } from "../../ui/Segmented";
import { stopTrusting, TrustedMark, useStillTrusted, useTrustedSessions } from "./trust";
import { ErrorLine } from "../../ui/States";
import { AgentBadge, BUTTON, ConfirmBar, Empty, QUIET } from "./ui";
import { count } from "./words";
import { ViewFrame } from "../../ui/ViewFrame";
import { Wait } from "../../ui/Wait";

const NO_STATE: CardState = {};
const MODE = <ModeButton />;

/** The review queue: agent changes that
 * met a guardrail, oldest first and grouped by session, each to accept or
 * reject. Accepting runs the change as a normal commit; rejecting archives it. */
export function Review() {
  useReviewPolling();
  const proposals = useReview((s) => s.proposals);
  const loaded = useReview((s) => s.loaded);
  const error = useReview((s) => s.error);
  const notes = useWorkspace((s) => s.notes);
  const [mode, setMode] = useDiffMode();
  const { states, leaving, decide, decideAll } = useDecisions();
  const cards = useRef(new Map<string, HTMLElement>());

  // Cards on their way out stay drawn until their animation ends.
  const shown = useMemo(() => oldestFirst([...proposals, ...leaving.filter((l) => !proposals.some((p) => p.id === l.id))]), [proposals, leaving]);
  const groups = useMemo(() => bySession(shown), [shown]);
  const order = useMemo(() => groups.flatMap((g) => g.proposals.map((p) => p.id)), [groups]);
  const gone = useMemo(() => new Set(leaving.map((l) => l.id)), [leaving]);

  /** Focus the card `delta` steps from `id`, skipping ones on their way out. */
  const step = useCallback(
    (id: string, delta: 1 | -1) => {
      const live = order.filter((o) => o === id || !gone.has(o));
      const next = live[live.indexOf(id) + delta];
      if (next) cards.current.get(next)?.focus();
    },
    [order, gone],
  );

  // J and K lead to the first card while no card has the focus, as after opening this view with the mouse.
  // A and R wait for that: they decide only on a card that is seen to be picked.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      if ((key !== "j" && key !== "k") || event.ctrlKey || event.metaKey || event.altKey || !freeKey(event) || modalOpen()) return;
      const first = cards.current.get(order.find((id) => !gone.has(id)) ?? "");
      if (!first || !inFocusedPane(first)) return;
      event.preventDefault();
      first.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [order, gone]);

  const onDecide = useCallback(
    (p: Proposal, verb: Verb) => {
      const card = cards.current.get(p.id);
      const hadFocus = Boolean(card && card.contains(document.activeElement));
      void decide(p, verb).then((ok) => {
        if (!ok || !hadFocus) return;
        // Keep the keyboard flow going: the next card, else the one before.
        // It slides into the decided card's place, so no scrolling is needed.
        const live = order.filter((o) => o === p.id || !gone.has(o));
        const at = live.indexOf(p.id);
        const next = live[at + 1] ?? live[at - 1];
        if (next) cards.current.get(next)?.focus({ preventScroll: true });
      });
    },
    [decide, order, gone],
  );

  const { trusted, reload: readTrust } = useTrustedSessions();
  const waiting = proposals.length;
  const openPath = useWorkspace.getState().openPath;

  return (
    <ViewFrame
      title="Review"
      count={waiting || undefined}
      className="pb-24"
      aside={MODE}
      middle={
        shown.length > 0 ? (
          <Segmented
            label="How changes are shown"
            value={mode}
            onChange={setMode}
            choices={[
              { value: "page", label: "As a page" },
              { value: "split", label: "Side by side" },
              { value: "unified", label: "Unified" },
            ]}
          />
        ) : undefined
      }
    >
      {error && (
        <div className="mt-4">
          <ErrorLine message={`Could not read the review queue: ${error}`} safe="Your notes are unchanged." onRetry={() => void useReview.getState().refresh()} />
        </div>
      )}

      {!loaded && shown.length === 0 && <Wait className="py-10 text-center" label="Reading the review queue" />}
      {loaded && shown.length === 0 && !error && <NothingToReview />}

      {groups.map((group) => (
        <section key={group.session} aria-label={`Proposals from ${group.client}`} className="mt-8">
          <SessionHeader group={group} trustedUntil={trusted[group.session]} onTrust={readTrust} live={group.proposals.filter((p) => !gone.has(p.id) && !states[p.id]?.busy)} onAll={decideAll} />
          <FlipList className="mt-3" order={group.proposals.map((p) => `${p.id}${gone.has(p.id) ? "-" : ""}`).join(",")}>
            {group.proposals.map((p) => (
              <div key={p.id} className="kr-leave" data-leaving={gone.has(p.id)} data-flip={p.id}>
                <div className="pb-4">
                  <ProposalCard
                    ref={(el: HTMLElement | null) => {
                      if (el) cards.current.set(p.id, el);
                      else cards.current.delete(p.id);
                    }}
                    proposal={p}
                    state={states[p.id] ?? NO_STATE}
                    mode={mode}
                    note={p.target ? notes.find((n) => n.path === p.target!.path) : undefined}
                    onDecide={(verb) => onDecide(p, verb)}
                    onOpen={openPath}
                    onStep={(delta) => step(p.id, delta)}
                  />
                </div>
              </div>
            ))}
          </FlipList>
        </section>
      ))}
    </ViewFrame>
  );
}

interface HeaderProps {
  group: SessionGroup;
  live: Proposal[];
  trustedUntil: number | undefined;
  /** Reads the trust again after it was stopped. */
  onTrust(): Promise<void>;
  onAll(group: SessionGroup, verb: Verb): Promise<void>;
}

/** A session's name, its count, whether it is trusted, and deciding all its proposals at once. */
function SessionHeader({ group, live, trustedUntil, onTrust, onAll }: HeaderProps) {
  const until = useStillTrusted(trustedUntil);
  const [asking, setAsking] = useState<Verb | null>(null);
  const [running, setRunning] = useState(false);
  const n = live.length;
  const plain = withoutPlans(live).length;
  const run = async (verb: Verb) => {
    setAsking(null);
    setRunning(true);
    await onAll({ ...group, proposals: live }, verb);
    setRunning(false);
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <AgentBadge client={group.client} />
        <span className="text-13 text-muted" title={`Session ${group.session}`}>
          session …{group.session.slice(-6)} · {count(group.proposals.length, "proposal")}
        </span>
        <TrustedMark until={until} />
        {until && (
          <button type="button" className={QUIET} onClick={() => void stopTrusting({ id: group.session, client: group.client }).then(onTrust)}>
            Stop trusting
          </button>
        )}
        <span className="ml-auto flex gap-1">
          <button type="button" className={QUIET} title={`Everything this ${group.client} session did`} onClick={() => showAgent(group.session)}>
            Open in Agents
          </button>
          {n > 1 && (
            <>
              {plain > 1 && (
                <button type="button" className={QUIET} disabled={running} onClick={() => setAsking("accept")}>
                  Accept all
                </button>
              )}
              <button type="button" className={QUIET} disabled={running} onClick={() => setAsking("reject")}>
                Reject all
              </button>
            </>
          )}
        </span>
      </div>
      {asking && (asking === "accept" ? plain : n) > 1 && (
        <div className="mt-2">
          <ConfirmBar
            title={`${asking === "accept" ? "Accept" : "Reject"} all ${count(asking === "accept" ? plain : n, "proposal")} from ${group.client}?`}
            detail={
              asking === "accept"
                ? `Each runs as its own commit, oldest first. Any that cannot apply stay here with the reason.${plain < n ? " A plan stays here too, for you to look at." : ""}`
                : "They move to the proposals archive. Your notes do not change."
            }
            confirm={asking === "accept" ? "Accept all" : "Reject all"}
            onConfirm={() => void run(asking)}
            onCancel={() => setAsking(null)}
          />
        </div>
      )}
    </div>
  );
}

function NothingToReview() {
  // What waits here depends on how much agents may do, in the vault and in a project with a rule of its own.
  const view = useAgentMode((s) => s.view);
  const notes = useWorkspace((s) => s.notes);
  const said = useMemo(() => {
    const titles = new Map(notes.filter((n) => n.kind === "project").map((n) => [n.project, titleOf(n)]));
    return waitWords(view, (folder) => titles.get(folder) ?? null);
  }, [view, notes]);
  const go = useWorkspace((s) => s.go);
  return (
    <Empty icon="review" title="Nothing to review">
      {said.map((words, i) => (
        <p key={words} className={i > 0 ? "mt-2" : ""}>
          {words}
        </p>
      ))}
      <button type="button" className={`${BUTTON} mt-4`} onClick={() => go({ view: "history" })}>
        Open History
      </button>
    </Empty>
  );
}
