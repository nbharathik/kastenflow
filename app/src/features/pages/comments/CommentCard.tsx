// The card beside commented words: who said what, the answers, a field to
// answer in, and Resolve. The person's own words can be corrected in place. It
// stands beside the text where the margin has the room, else under the words.

import "./comment-card.css";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import type { CommentAnchor, PageComment } from "../../../lib/vault/annotation-types";
import { Button } from "../../../ui/Button";
import { Popup } from "../page/Popup";
import { draftKey, draftOf } from "./comment-drafts";
import { authorName, saidAt } from "./comment-groups";
import type { CommentMarks, WordsBox } from "./comment-marks";
import type { CommentActions } from "./comment-store";
import { isMine, type Thread } from "./threads";
import { WordsField } from "./WordsField";

/** The card's width, and the room kept around it. */
const WIDTH = 320;
const EDGE = 8;
/** What the counts take of the margin beside the text. */
const COUNTS = 44;

interface Room {
  left: number;
  top: number;
  width: number;
}

/** Where the card goes for words at `box`: beside the text when `room` (the page's visible part) is wide enough, else under the words. */
export function cardSpot(box: WordsBox, room: Room): { left: number; top: number; width: number } {
  const width = Math.min(WIDTH, room.width - 2 * EDGE);
  const beside = box.edge + COUNTS - room.left;
  if (beside + width + EDGE <= room.width) return { left: beside, top: box.top - room.top - EDGE, width };
  return { left: Math.max(EDGE, Math.min(box.left - room.left, room.width - width - EDGE)), top: box.bottom - room.top + 6, width };
}

interface Props {
  threads: readonly Thread[];
  /** The ids the card was opened for, whose words it stands beside. */
  ids: readonly string[];
  /** Where a new comment goes, when the card is for one. */
  picked?: CommentAnchor;
  /** The count in the margin that opened it; a press on it is its own. */
  button: HTMLElement | null;
  focus: boolean;
  pageKey: string;
  actions: CommentActions;
  marks: CommentMarks;
  onClose(): void;
}

export function CommentCard({ threads, ids, picked, button, focus, pageKey, actions, marks, onClose }: Props) {
  const spot = useRef<HTMLDivElement>(null);
  const anchor = useMemo(() => ({ current: button }), [button]);
  const place = useCallback(() => {
    const at = spot.current;
    const page = at?.offsetParent;
    const box = marks.box(ids);
    if (!at || !page || !box) return;
    const { left, top } = page.getBoundingClientRect();
    const where = cardSpot(box, { left, top, width: page.clientWidth });
    at.style.left = `${where.left}px`;
    at.style.top = `${where.top + page.scrollTop}px`;
    at.style.width = `${where.width}px`;
  }, [marks, ids]);
  useLayoutEffect(() => {
    place();
    spot.current?.firstElementChild?.scrollIntoView?.({ block: "nearest" });
    const page = spot.current?.offsetParent;
    if (!page || typeof ResizeObserver === "undefined") return;
    const sized = new ResizeObserver(place);
    sized.observe(page);
    sized.observe(marks.dom);
    return () => sized.disconnect();
  }, [place, marks]);

  // Back in the text, whatever opened the card; a press elsewhere takes the focus there itself.
  const close = useCallback(() => {
    if (spot.current?.contains(document.activeElement)) marks.dom.focus({ preventScroll: true });
    onClose();
  }, [marks, onClose]);
  // Typing in the text goes on without the card.
  useEffect(() => {
    const { dom } = marks;
    dom.addEventListener("beforeinput", onClose);
    return () => dom.removeEventListener("beforeinput", onClose);
  }, [marks, onClose]);

  return (
    <div ref={spot} className="kasten-comment-spot">
      <Popup label={picked ? "New comment" : "Comments on these words"} className="kasten-comment-card" anchor={anchor} takesFocus={focus} onClose={close}>
        {picked && (
          <WordsField
            draft={draftKey(pageKey, "new")}
            label="Comment on these words"
            placeholder="Add a comment…"
            send="Comment"
            focus
            onSend={async (words) => {
              const added = await actions.add(words, picked);
              if (added) close();
              return added !== null;
            }}
          />
        )}
        {threads.map((thread, i) => (
          <ThreadView key={thread.comment.id} thread={thread} pageKey={pageKey} actions={actions} focus={focus && i === 0} onSettled={() => threads.length === 1 && close()} />
        ))}
      </Popup>
    </div>
  );
}

function ThreadView({ thread, pageKey, actions, focus, onSettled }: { thread: Thread; pageKey: string; actions: CommentActions; focus: boolean; onSettled(): void }) {
  const { comment, answers } = thread;
  const [busy, setBusy] = useState(false);
  const settle = async () => {
    setBusy(true);
    const done = await actions.resolve(comment.id, true);
    setBusy(false);
    if (done) onSettled();
  };
  return (
    <section className="kasten-thread" aria-label={`Comment by ${authorName(comment.author).name}`}>
      <Said comment={comment} pageKey={pageKey} actions={actions} />
      {answers.map((answer) => (
        <Said key={answer.id} comment={answer} pageKey={pageKey} actions={actions} answer />
      ))}
      <WordsField draft={draftKey(pageKey, `answer:${comment.id}`)} label="Answer" placeholder="Answer…" send="Answer" focus={focus} onSend={async (words) => (await actions.reply(comment.id, words)) !== null} />
      <div className="kasten-thread-foot">
        <Button size="sm" tone="quiet" icon="check" disabled={busy} title="Take it off the page; the Comments tab keeps it" onClick={() => void settle()}>
          Resolve
        </Button>
      </div>
    </section>
  );
}

/** What one person or agent said; the person's own can be corrected. */
function Said({ comment, pageKey, actions, answer = false }: { comment: PageComment; pageKey: string; actions: CommentActions; answer?: boolean }) {
  const author = authorName(comment.author);
  const time = saidAt(comment.created);
  const key = draftKey(pageKey, `correct:${comment.id}`);
  // A correction begun and not sent goes on where it was.
  const [correcting, setCorrecting] = useState(() => draftOf(key) !== undefined);
  const again = useRef<HTMLButtonElement>(null);
  const done = () => {
    setCorrecting(false);
    // The button is back once this is drawn.
    requestAnimationFrame(() => again.current?.focus({ preventScroll: true }));
  };
  return (
    <div className={`kasten-said${answer ? " is-answer" : ""}`}>
      <div className="kasten-said-head">
        <span className={`kasten-said-author${author.agent ? " is-agent" : ""}`}>{author.agent ? `Agent · ${author.name}` : author.name}</span>
        {time && <time dateTime={comment.created ?? undefined}>{time}</time>}
        {comment.edited && <span title={saidAt(comment.edited) ?? undefined}>corrected</span>}
        {isMine(comment) && !correcting && (
          <button ref={again} type="button" className="kasten-said-correct" onClick={() => setCorrecting(true)}>
            Correct
          </button>
        )}
      </div>
      {correcting ? (
        <WordsField
          draft={key}
          label="Correct your words"
          send="Save"
          initial={comment.text}
          focus
          onCancel={done}
          onSend={async (words) => {
            const kept = await actions.edit(comment.id, words);
            if (kept) done();
            return kept !== null;
          }}
        />
      ) : (
        <p className="kasten-said-text">{comment.text}</p>
      )}
    </div>
  );
}
