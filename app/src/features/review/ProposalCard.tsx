// One proposal as a card: who proposed it and when, the note and what would
// change, why it waits (the guardrail), the agent's own note, the change
// itself, and Accept or Reject. A and R decide while the card has focus;
// J and K move between cards.

import { useMemo, type KeyboardEvent, type ReactNode, type Ref } from "react";

import { lazyNow } from "../../lib/lazy-now";
import { relativeTime } from "../../lib/dates";
import { isPagePath } from "../../lib/vault/note-name";
import type { NoteMeta, Proposal } from "../../lib/vault/types";
import { Icon } from "../../ui/Icon";
import { DiagramProposalChange, isDiagramProposal } from "../diagrams/ai/ProposalChange";
import { isPlan, planFacts, planKinds } from "../organise/proposal";
import { iconOf, titleOf } from "../workspace/names";
import { isTextChange } from "../chat/review/stale";
import { showSuggestion } from "../suggestions/store";
import type { CardState, ChangeMode, Verb } from "./decide";
import { isDeckProposal } from "./deck/deck-changes";
import { diffLines } from "./diff";
import { DiffStats, DiffView } from "./DiffView";
import { DrawnChange } from "./DrawnChange";
import { bodyOf } from "./page-blocks";
import { millisOf } from "./group";
import { PageChange } from "./PageChange";
import { BUTTON, Callout, ClientBadge, PRIMARY } from "./ui";
import { descriptionOf, opWords } from "./words";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Kbd } from "../../ui/Kbd";
import { lineIcon } from "../../ui/glyph";

/** A deck proposal is drawn as slides. The slides code is large, so it loads with the first one shown. */
const DeckChange = lazyNow(() => import("./deck/DeckChange").then((m) => m.default));

/** The picture of an animation that is proposed, loaded with the first one shown. */
const AnimationStill = lazyNow(() => import("../animations/review/Still").then((m) => m.default));

interface CardProps {
  proposal: Proposal;
  state: CardState;
  mode: ChangeMode;
  /** The target note, when it is a note that exists. */
  note: NoteMeta | undefined;
  onDecide(verb: Verb): void;
  onOpen(path: string): void;
  /** Moves focus to the next (1) or previous (-1) card. */
  onStep(delta: 1 | -1): void;
  ref?: Ref<HTMLElement>;
  /** Draws the change in place of the card's own (the chat draws a text change one by one). */
  change?: ReactNode;
  /** Takes the place of Accept and Reject (the chat's stale card and its per-hunk Keep). */
  footer?: ReactNode;
}

const typing = (target: EventTarget) => {
  const el = target as HTMLElement;
  return el.isContentEditable || el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
};

export function ProposalCard({ proposal: p, state, mode, note, onDecide, onOpen, onStep, ref, change, footer }: CardProps) {
  const words = opWords(p.op);
  const created = millisOf(p.created);
  const busy = Boolean(state.busy);

  const onKey = (event: KeyboardEvent<HTMLElement>) => {
    if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) return;
    const key = event.key.toLowerCase();
    if (key === "a" || key === "r") {
      if (!busy) onDecide(key === "a" ? "accept" : "reject");
    } else if (key === "j" || key === "k") onStep(key === "j" ? 1 : -1);
    else return;
    event.preventDefault();
  };

  return (
    <article
      ref={ref}
      tabIndex={0}
      onKeyDown={onKey}
      aria-label={`${words}${p.target ? ` in ${p.target.title}` : ""}, proposed by ${p.client}`}
      aria-busy={busy}
      data-proposal={p.id}
      className="rounded-lg border border-line bg-canvas shadow-(--kr-shadow) outline-none transition-[border-color,box-shadow] focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/15"
    >
      <div className="px-4 pb-1 pt-3.5">
        <div className="flex items-center gap-2 text-12 text-muted">
          <ClientBadge client={p.client} />
          <time dateTime={p.created} title={created === null ? p.created : new Date(created).toLocaleString()}>
            {created === null ? p.created : relativeTime(created)}
          </time>
        </div>
        <h3 className="mt-2 text-16 font-semibold leading-snug">
          <Target proposal={p} note={note} onOpen={onOpen} />
        </h3>
        {(p.target || newThing(p)) && <p className="mt-0.5 text-13 text-muted">{words}</p>}
      </div>

      <div className="space-y-2.5 px-4 pt-2">
        <Callout tone="warn" icon="alert">
          {p.reason}
        </Callout>
        {p.note && (
          <p className="flex items-start gap-2 text-13 leading-snug">
            <Icon name="chat" className="mt-px size-4 text-muted" />
            <span>
              <span className="text-muted">Agent's note: </span>
              {p.note}
            </span>
          </p>
        )}
        {change ?? <ProposalChange proposal={p} mode={mode} />}
        {state.failed && (
          <Callout tone="bad" icon="alert" role="alert">
            <span className="font-medium">Could not {state.failed.verb}.</span> {state.failed.reason}
          </Callout>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line px-4 py-2.5">
        {footer ?? (
          <>
            <button type="button" className={PRIMARY} disabled={busy} aria-keyshortcuts="A" onClick={() => onDecide("accept")}>
              {acceptWords(p, state)}
              <Kbd keys="A" />
            </button>
            <button type="button" className={BUTTON} disabled={busy} aria-keyshortcuts="R" onClick={() => onDecide("reject")}>
              {state.busy === "reject" ? "Rejecting…" : "Reject"}
              <Kbd keys="R" />
            </button>
            {isTextChange(p) && (
              <button type="button" className={`${BUTTON} is-quiet ml-auto`} onClick={() => showSuggestion(p.id, p.target.path)}>
                Show in the page
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

/** What a proposal without a target makes, or null when it makes no one thing (a tag's fields, a batch): then its words are the heading. */
function newThing(p: Proposal): string | null {
  switch (p.op.kind) {
    case "capture":
    case "create_note":
      return "New note";
    case "create_deck":
      return "New deck";
    case "request_smart_pages":
      return "Turn on smart pages?";
    default:
      return null;
  }
}

/** The words on the main button. A plan is never accepted from its card: the button leads to it. */
export function acceptWords(p: Proposal, state: CardState): string {
  if (isPlan(p)) return "Look at the plan";
  return state.busy === "accept" ? "Accepting…" : "Accept";
}

/** The note the proposal is about; its title opens it. */
function Target({ proposal: p, note, onOpen }: { proposal: Proposal; note: NoteMeta | undefined; onOpen(path: string): void }) {
  if (!p.target && isPlan(p)) return <span>{planFacts(p.op).project}</span>;
  if (!p.target) return <span>{newThing(p) ?? opWords(p.op)}</span>;
  if (p.target.path.endsWith(".deck")) {
    return (
      <button type="button" onClick={() => onOpen(p.target!.path)} title={`Open ${p.target.path}`} className="flex max-w-full items-center gap-2 rounded text-left hover:underline hover:decoration-line hover:underline-offset-4">
        <IconOrEmoji icon={lineIcon("present")} />
        <span className="truncate">{p.target.title}</span>
      </button>
    );
  }
  if (!note) {
    return (
      <span className="flex items-center gap-2">
        <IconOrEmoji icon={lineIcon(p.target.path.endsWith(".canvas") ? "board" : "page")} />
        {p.target.title}
      </span>
    );
  }
  return (
    <button type="button" onClick={() => onOpen(note.path)} title={`Open ${note.path}`} className="flex max-w-full items-center gap-2 rounded text-left hover:underline hover:decoration-line hover:underline-offset-4">
      <IconOrEmoji icon={iconOf(note)} />
      <span className="truncate">{titleOf(note)}</span>
    </button>
  );
}

/** The change: slides for a deck, two pictures for a diagram, else a diff when there is text after it, else the core's words. `asPage` draws a page's text as the page reads. */
export function ProposalChange({ proposal: p, mode, asPage = false }: { proposal: Proposal; mode: ChangeMode; asPage?: boolean }) {
  if (isPlan(p)) return <PlanChange proposal={p} />;
  if (isDiagramProposal(p)) return <DiagramProposalChange proposal={p} />;
  if (typeof p.op.still === "string" && (p.op.kind === "make_animation" || p.op.kind === "edit_animation")) {
    return (
      <div className="space-y-2.5">
        <AnimationStill inside={p.op.still} settings={p.op.settings} title={p.target?.title ?? "the animation"} />
        <TextChange proposal={p} mode={mode} asPage={false} />
      </div>
    );
  }
  if (!isDeckProposal(p)) return <TextChange proposal={p} mode={mode} asPage={asPage && (!p.target || isPagePath(p.target.path))} />;
  return (
    <DeckChange waiting={<p aria-busy="true" className="rounded-md border border-line bg-panel px-3 py-2 text-13 text-muted">{descriptionOf(p.diff) || "Reading the slides…"}</p>} proposal={p} />
  );
}

/** A new page's text, where the agent wrote the whole of it. */
const isNewPage = (p: Proposal) => p.before === null && (p.op.kind === "create_note" || p.op.kind === "capture");

/** A plan in short: what it is after, and how many changes of each kind. The trees and the ticks are in its dialog. */
function PlanChange({ proposal: p }: { proposal: Proposal }) {
  const { note } = planFacts(p.op);
  const kinds = planKinds(p.op).map(({ label, n }) => `${label} ${n}`);
  return (
    <div className="rounded-md border border-line bg-panel px-3 py-2 text-13">
      {note && note !== p.note && <p className="mb-1">{note}</p>}
      <p className="text-muted">{kinds.join(" · ") || "No changes."}</p>
    </div>
  );
}

function TextChange({ proposal: p, mode, asPage }: { proposal: Proposal; mode: ChangeMode; asPage: boolean }) {
  const lines = useMemo(() => (p.after === null ? null : diffLines(p.before ?? "", p.after)), [p.before, p.after]);
  const words = descriptionOf(p.diff);
  // A new page brings more than its text: its tags, properties and place are lines of their own under the first.
  const [head = "", ...facts] = words.split("\n").filter((line) => line.trim());
  const label = `Changes to ${p.target?.title ?? "the new note"}`;
  if (!lines) {
    return <p className="whitespace-pre-line rounded-md border border-line bg-panel px-3 py-2 text-13">{words || p.diff || "No details."}</p>;
  }
  return (
    <div className="overflow-hidden rounded-md border border-line">
      <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-1.5 text-12 text-muted">
        <span className="min-w-0 flex-1 truncate">{head || (p.before === null ? "New text" : p.target?.path ?? "Changes")}</span>
        <DiffStats lines={lines} />
      </div>
      {facts.length > 0 && (
        <ul aria-label="What the page gets besides its text" className="border-b border-line px-3 py-1.5 text-13">
          {facts.map((fact, i) => (
            <li key={i} className="break-words">{fact}</li>
          ))}
        </ul>
      )}
      {asPage ? (
        <PageChange title={p.target?.title ?? "the new note"} before={bodyOf(p.before)} after={bodyOf(p.after)} lines={lines} />
      ) : mode === "page" && (isTextChange(p) || isNewPage(p)) ? (
        <DrawnChange path={p.target?.path ?? "inbox/new.md"} before={p.before} after={p.after!} label={label} />
      ) : (
        <div className="max-h-[30rem] overflow-auto">
          <DiffView lines={lines} mode={mode === "page" ? "unified" : mode} label={label} />
        </div>
      )}
    </div>
  );
}
