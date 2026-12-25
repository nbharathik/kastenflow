// One stack of comments: the comments of a section, of the page as a whole or
// the ones that lost their place, each with its author, its words, and what
// can be done to it (resolve, reopen, attach again), and a place to add one.

import "./comments.css";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { brief } from "../../annotations/brief";
import { commentDraft, commentSent, setCommentDraft, useCommentDraft, writeCommentDrafts, type DraftPage } from "./comment-drafts";
import { authorName, openIn, saidAt, type PlacedComment } from "./comment-groups";
import { useAddFocus } from "./focus-add";
import { Words } from "../../../ui/Words";

interface ItemProps {
  item: PlacedComment;
  onResolve(resolved: boolean): void;
  /** Scrolls to the comment's words in the page; false when they cannot be shown. */
  onShow(): boolean;
  /** Attaches the comment to the selected words (or the page); only for a detached one. */
  onAttach?: () => void;
  attachTitle?: string;
}

function CommentItem({ item, onResolve, onShow, onAttach, attachTitle }: ItemProps) {
  const { comment, answers = [], place } = item;
  const author = authorName(comment.author);
  const resolved = Boolean(comment.resolved);
  const time = saidAt(comment.created);
  const quote = comment.anchor.quote;
  const found = "range" in place && place.range !== null;
  return (
    <li data-flip={comment.id} className={`kasten-comment${author.agent ? " is-agent" : ""}${resolved ? " is-resolved" : ""}`}>
      <div className="kasten-comment-head">
        <span className={`kasten-comment-author${author.agent ? " is-agent" : ""}`} title={author.agent ? `Written by the agent ${author.name}` : undefined}>
          {author.agent ? `Agent · ${author.name}` : author.name}
        </span>
        {time && <time dateTime={comment.created ?? undefined}>{time}</time>}
        {resolved && <span className="kasten-comment-state">Resolved</span>}
      </div>
      {quote &&
        (found ? (
          <button type="button" className="kasten-comment-quote" title="Show these words in the page" onClick={onShow}>
            “{brief(quote)}”
          </button>
        ) : (
          <p className="kasten-comment-quote">“{brief(quote)}”</p>
        ))}
      <p className="kasten-comment-text">{comment.text}</p>
      {answers.length > 0 && (
        <ul className="kasten-comment-answers" aria-label="Answers">
          {answers.map((answer) => (
            <li key={answer.id}>
              <span className="kasten-comment-author">{authorName(answer.author).name}</span>
              <p className="kasten-comment-text">{answer.text}</p>
            </li>
          ))}
        </ul>
      )}
      <div className="kasten-comment-actions">
        {resolved ? (
          <button type="button" className="kasten-comment-btn" onClick={() => onResolve(false)}>
            Reopen
          </button>
        ) : (
          <button type="button" className="kasten-comment-btn" onClick={() => onResolve(true)}>
            Resolve
          </button>
        )}
        {onAttach && (
          <button type="button" className="kasten-comment-btn" title={attachTitle} onClick={onAttach}>
            Attach here
          </button>
        )}
      </div>
    </li>
  );
}

export interface AddProps {
  label: string;
  /** Whose words are being written: they are kept until they are sent (comment-drafts.ts). */
  page: DraftPage;
  /** The part of the page they are for, of all it has now. */
  part: string;
  parts: readonly string[];
  /** The words of the page the comment will be on. */
  about?: string | null;
  onAbout?: () => void;
  /** The pane whose panel can ask for the cursor here. */
  pane?: string | null;
  onAdd(text: string): Promise<boolean>;
}

/** A place to write a comment. */
export function AddComment({ label, page, part, parts, about, onAbout, pane = null, onAdd }: AddProps) {
  const row = useId();
  const text = useCommentDraft(page, part, parts);
  const [busy, setBusy] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  useAddFocus(field, pane);
  // Hidden or closed, the field leaves nothing waiting; nor does the window.
  useEffect(() => {
    window.addEventListener("pagehide", writeCommentDrafts);
    document.addEventListener("visibilitychange", writeCommentDrafts);
    return () => {
      window.removeEventListener("pagehide", writeCommentDrafts);
      document.removeEventListener("visibilitychange", writeCommentDrafts);
      writeCommentDrafts();
    };
  }, []);
  const submit = async () => {
    // As they are now: the key can come before the field was drawn with the last letter.
    const words = commentDraft(page, part, parts);
    if (!words.trim() || busy) return;
    setBusy(true);
    const added = await onAdd(words);
    setBusy(false);
    if (added) commentSent(page, part, words, parts);
  };
  return (
    <form
      data-flip={row}
      className="kasten-comment-add"
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      {about && (
        <p className="kasten-comment-about">
          <span>On</span>
          <span className="kasten-comment-about-quote" title={about}>
            “{brief(about, 60)}”
          </span>
          {onAbout && (
            <button type="button" onClick={onAbout} title="Comment on the whole page instead">
              Whole page
            </button>
          )}
        </p>
      )}
      <div className="kasten-comment-field">
        <textarea
          ref={field}
          rows={1}
          value={text}
          placeholder="Add a comment…"
          aria-label={label}
          onChange={(event) => setCommentDraft(page, part, event.target.value, parts)}
          onBlur={writeCommentDrafts}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        <button type="submit" className="kasten-comment-btn is-primary" disabled={!text.trim() || busy}>
          <Words room="Adding…">{busy ? "Adding…" : "Comment"}</Words>
        </button>
      </div>
    </form>
  );
}

interface StackProps {
  /** The stack's name: a section's title, "Whole page", "Detached". */
  title: ReactNode;
  /** A number before the title, for a section. */
  number?: number;
  items: PlacedComment[];
  showResolved: boolean;
  /** Goes to the stack's section in the page. */
  onGo?: () => void;
  onResolve(id: string, resolved: boolean): void;
  onShow(item: PlacedComment): boolean;
  /** Present on the stack of detached comments. */
  onAttach?: (item: PlacedComment) => void;
  attachTitle?: string;
  /** A place to add a comment. */
  add?: AddProps;
  /** A line under the title. */
  note?: string;
  className?: string;
  /** The only stack there is: it needs no heading over it. */
  bare?: boolean;
}

export function CommentStack({ title, number, items, showResolved, onGo, onResolve, onShow, onAttach, attachTitle, add, note, className = "", bare = false }: StackProps) {
  const head = useId();
  const open = openIn(items);
  const shown = showResolved ? items : items.filter((item) => !item.comment.resolved);
  return (
    <section className={`kasten-comment-stack${className ? ` ${className}` : ""}`} aria-label={typeof title === "string" ? `Comments: ${title}` : "Comments"}>
      {!bare && (
        <h3 data-flip={head} className="kasten-comment-stack-head">
          {number !== undefined && <span className="kasten-comment-stack-number">{number}</span>}
          {onGo ? (
            <button type="button" title="Go to this section" onClick={onGo}>
              {title}
            </button>
          ) : (
            <span>{title}</span>
          )}
          {items.length > 0 && <span className="kasten-comment-stack-count">{open > 0 ? `${open} open` : "all resolved"}</span>}
        </h3>
      )}
      {note && <p data-flip={`${head} note`} className="kasten-comment-note">{note}</p>}
      {shown.length > 0 && (
        <ul className="kasten-comment-list">
          {shown.map((item) => (
            <CommentItem key={item.comment.id} item={item} onResolve={(resolved) => onResolve(item.comment.id, resolved)} onShow={() => onShow(item)} onAttach={onAttach && (() => onAttach(item))} attachTitle={attachTitle} />
          ))}
        </ul>
      )}
      {add && <AddComment key={add.part} {...add} />}
    </section>
  );
}
