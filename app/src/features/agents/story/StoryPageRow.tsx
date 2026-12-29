// One page of a session's story: folded, its name with how much changed and
// when; open, each change drawn as the page reads. Keep folds a change away as
// looked at, Undo takes it back; both work for the page as a whole too.

import type { NoteMeta, Proposal } from "../../../lib/vault/types";
import { lineIcon } from "../../../ui/glyph";
import { Icon } from "../../../ui/Icon";
import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Words } from "../../../ui/Words";
import { describeChange } from "../../review/change-words";
import type { CardState, Verb } from "../../review/decide";
import { FileChange } from "../../review/FileChange";
import { clock } from "../../review/group";
import { ProposalChange } from "../../review/ProposalCard";
import { BUTTON, Callout, Pill, QUIET } from "../../review/ui";
import { UndoOutcome } from "../../review/UndoOutcome";
import { count, opWords } from "../../review/words";
import { iconOf, titleOf } from "../../workspace/names";
import { changeKey, iconFor, OTHER, type StoryChange, type StoryPage } from "./pages";
import type { Steer } from "./use-steer";

export interface PageRowProps {
  page: StoryPage;
  note: NoteMeta | undefined;
  open: boolean;
  onToggle(path: string): void;
  undone: ReadonlySet<string>;
  looked: ReadonlySet<string>;
  steer: Steer;
  /** Keeps these changes as looked at, or lets them show again. */
  onLook(keys: string[], looked: boolean): void;
  /** One commit at a time can be undone: in the desktop app. */
  single: boolean;
  /** What is being decided on each proposal, by id. */
  states: Record<string, CardState>;
  onDecide(proposal: Proposal, verb: Verb): void;
  onOpen(path: string): void;
}

/** What is still to look at on a page. */
export const leftOn = (page: StoryPage, undone: ReadonlySet<string>, looked: ReadonlySet<string>): StoryChange[] =>
  page.changes.filter((c) => !undone.has(c.commit.id) && !looked.has(changeKey(page.path, c.commit.id)));

export function StoryPageRow(props: PageRowProps) {
  const { page, note, open, onToggle, undone, looked, steer, onLook, onOpen } = props;
  const title = note ? titleOf(note) : page.name;
  const left = leftOn(page, undone, looked);
  const canUndo = page.changes.some((c) => !undone.has(c.commit.id));
  const busy = steer.busy !== null;
  const shared = page.changes.filter((c) => c.others > 0 && !undone.has(c.commit.id));
  const said = steer.outcome?.at === page.path ? steer.outcome : null;
  const facts = [page.changes.length > 0 && count(page.changes.length, "change"), clock(page.last)].filter(Boolean).join(" · ");
  const allUndone = page.changes.length > 0 && !canUndo;
  return (
    <li className="kasten-story-page" data-story-page={page.path}>
      <div className="kasten-story-head">
        <button type="button" className="kasten-story-toggle" aria-expanded={open} title={page.path || undefined} onClick={() => onToggle(page.path)}>
          <Icon name="chevron" className="kasten-story-chevron size-3.5" />
          <IconOrEmoji icon={note ? iconOf(note) : lineIcon(iconFor(page.path))} />
          <span className="kasten-story-title">{title}</span>
          <span className="kasten-story-facts">{facts}</span>
          {page.proposals.length > 0 && <Pill tone="warn">{page.proposals.length} waiting</Pill>}
          {allUndone && <Pill>Undone</Pill>}
        </button>
        {left.length > 0 && (
          <button
            type="button"
            className={QUIET}
            disabled={busy}
            aria-label={`Keep the changes in ${title}`}
            title="You have looked at it: it folds away here. The page stays as it is"
            onClick={() => onLook(left.map((c) => changeKey(page.path, c.commit.id)), true)}
          >
            Keep
          </button>
        )}
        {canUndo && page.path !== OTHER && (
          <button type="button" className={QUIET} disabled={busy} aria-label={`Undo the changes in ${title}`} onClick={() => void steer.undoPage(page.path, title)}>
            <Words room="Undoing…">{steer.busy === page.path ? "Undoing…" : "Undo"}</Words>
          </button>
        )}
      </div>
      {said && (
        <div className="space-y-2 pb-3 pl-[27px]">
          {("error" in said.said || said.said.conflict) && <UndoOutcome outcome={said.said} />}
          {said.together > 0 && (
            <Callout tone="warn" role="status">
              <p>
                {said.together === 1 ? "One change here also changed another page, so it was" : `${said.together} changes here also changed other pages, so they were`} left as {said.together === 1 ? "it is" : "they are"}.
              </p>
              {props.single && shared.length > 0 && (
                <button type="button" className={`${BUTTON} mt-2`} disabled={busy} onClick={() => void steer.undoCommits(page.path, shared.map((c) => c.commit.id), title)}>
                  Undo {said.together === 1 ? "it" : "them"} on every page
                </button>
              )}
            </Callout>
          )}
        </div>
      )}
      {open && (
        <div className="kasten-story-body">
          {page.proposals.map((p) => (
            <Waiting key={p.id} proposal={p} state={props.states[p.id]} onDecide={props.onDecide} />
          ))}
          {page.changes.map((change) => (
            <Change key={change.commit.id + (change.file?.path ?? "")} change={change} title={title} row={props} />
          ))}
          {note && (
            <div>
              <button type="button" className={QUIET} onClick={() => onOpen(note.path)}>
                Open the page
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Change({ change, title, row }: { change: StoryChange; title: string; row: PageRowProps }) {
  const { page, note, undone, looked, steer, onLook, single } = row;
  const { commit, file, others } = change;
  const key = changeKey(page.path, commit.id);
  const isUndone = undone.has(commit.id);
  const isLooked = !isUndone && looked.has(key);
  const words = describeChange(commit.summary);
  const said = steer.outcome?.at === key ? steer.outcome.said : null;
  // What happened, then the page's name only where the page's row does not say it.
  const what = page.path === OTHER ? `${words.action ?? ""} ${words.subject}`.trim() : (words.action ?? words.subject);
  return (
    <article className="kasten-story-change" aria-label={`${what}, ${clock(commit.time)}`}>
      <div className="kasten-story-line">
        <span>
          {what}
          {words.detail && ` ${words.detail}`} <span className="kasten-story-quiet">{clock(commit.time)}</span>
        </span>
        {commit.approvedBy && commit.approvedBy !== "autonomous-mode" && <Pill tone="ok">You approved it</Pill>}
        {commit.mode === "autonomous" && <Pill title="Made while agents were set to Autonomous">On its own</Pill>}
        {isUndone && <Pill>Undone</Pill>}
        {!isUndone && (
          <button type="button" className={QUIET} aria-pressed={isLooked} onClick={() => onLook([key], !isLooked)}>
            {isLooked ? "Kept" : "Keep"}
          </button>
        )}
        {!isUndone && single && !commit.merge && (
          <button type="button" className={QUIET} disabled={steer.busy !== null} title={others > 0 ? `It is one change of ${count(others + 1, "page")}, so all of them go back` : undefined} onClick={() => void steer.undoCommits(key, [commit.id], title)}>
            <Words room="Undoing…">{steer.busy === key ? "Undoing…" : others > 0 ? `Undo on ${count(others + 1, "page")}` : "Undo"}</Words>
          </button>
        )}
      </div>
      {said && <UndoOutcome outcome={said} />}
      {!isLooked && !isUndone && (file ? <FileChange file={file} note={note} withSource={false} look="page" bare /> : <p className="kasten-story-quiet">There is nothing to show for this change.</p>)}
    </article>
  );
}

/** A change it asked for and that is not written: accepting it writes it. */
function Waiting({ proposal: p, state, onDecide }: { proposal: Proposal; state: CardState | undefined; onDecide(proposal: Proposal, verb: Verb): void }) {
  const busy = Boolean(state?.busy);
  return (
    <article className="kasten-story-change" aria-label={`Waiting: ${opWords(p.op)}`}>
      <div className="kasten-story-line">
        <span>
          {opWords(p.op)} <span className="kasten-story-quiet">waits for you</span>
        </span>
        <button type="button" className={BUTTON} disabled={busy} onClick={() => onDecide(p, "accept")}>
          <Words room="Accepting…">{state?.busy === "accept" ? "Accepting…" : "Accept"}</Words>
        </button>
        <button type="button" className={QUIET} disabled={busy} onClick={() => onDecide(p, "reject")}>
          <Words room="Rejecting…">{state?.busy === "reject" ? "Rejecting…" : "Reject"}</Words>
        </button>
      </div>
      <p className="kasten-story-quiet">{p.reason}</p>
      {p.note && <p className="kasten-story-quiet">The agent says: {p.note}</p>}
      <ProposalChange proposal={p} mode="unified" asPage />
      {state?.failed && (
        <Callout tone="bad" icon="alert" role="alert">
          <span className="font-medium">Could not {state.failed.verb}.</span> {state.failed.reason}
        </Callout>
      )}
    </article>
  );
}
