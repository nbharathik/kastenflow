// The comments in the page itself: the lines under the words they are about,
// the counts in the margin, and the card that opens beside them. It stands in
// the page's scrolling part, so the card goes along as the page scrolls.
// Comments on the whole page, and those whose words are gone, are the panel's.

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { CommentAnchor } from "../../../lib/vault/annotation-types";
import type { VaultClient } from "../../../lib/vault/types";
import type { PageEditorHandle } from "../editor/page-handle";
import { PICKED } from "./comment-marks";
import { registerCommentable } from "./comment-registry";
import { useCommentActions, useCommentList } from "./comment-store";
import { threadsOf } from "./threads";
import { MOST_QUOTE } from "./use-comments";

/** The card loads when the first comment is opened. */
const CommentCard = lazy(() => import("./CommentCard").then((m) => ({ default: m.CommentCard })));

interface Props {
  client: VaultClient;
  /** The open page's path (its draft path while it has none). */
  path: string;
  /** Which page this is, for words begun and not sent. */
  pageKey: string;
  editor: RefObject<Pick<PageEditorHandle, "comments" | "caret" | "selectedWords"> | null>;
  /** Counts the times the editor became ready. */
  ready: number;
}

/** What the card shows: the comments with these ids, or a new one on the words picked. */
interface Shown {
  ids: string[];
  /** Where the new comment goes. */
  picked?: CommentAnchor;
  /** The count it was opened with. */
  button: HTMLElement | null;
  /** Whether the card takes the focus; a click on the words leaves it in the text. */
  focus: boolean;
}

export function PageComments({ client, path, pageKey, editor, ready }: Props) {
  const { comments } = useCommentList(client, path);
  const actions = useCommentActions(client, path);
  const threads = useMemo(() => threadsOf(comments ?? []).filter((thread) => !thread.comment.resolved), [comments]);
  const [shown, setShown] = useState<Shown | null>(null);
  const now = useRef(shown);
  useEffect(() => {
    now.current = shown;
  }, [shown]);

  const open = useCallback((ids: string[], button: HTMLElement | null) => {
    // The count that opened the card closes it too.
    setShown((was) => (button && was?.button === button && was.ids.join() === ids.join() ? null : { ids, button, focus: button !== null }));
  }, []);

  // The lines, again whenever the comments change or the editor starts again.
  useEffect(() => {
    editor.current?.comments.show(
      threads.filter(({ comment }) => comment.anchor.quote).map(({ comment }) => ({ id: comment.id, anchor: comment.anchor })),
      open,
    );
  }, [threads, ready, editor, open]);
  useEffect(() => {
    editor.current?.comments.look(shown?.ids ?? []);
  }, [shown, ready, editor]);

  useEffect(() => {
    const text = editor.current;
    if (!text) return;
    const { dom } = text.comments;
    return registerCommentable({
      dom: dom.closest<HTMLElement>(".kasten-page") ?? dom,
      comment: () => {
        // Nobody has been in the text yet: there is no block that is meant.
        if (text.caret() === null && !text.selectedWords(1)) return false;
        const picked = text.comments.pick(MOST_QUOTE);
        if (picked) setShown({ ids: [PICKED], picked, button: null, focus: true });
        return picked !== null;
      },
      go: (step) => {
        const ids = text.comments.go(step, now.current?.ids ?? []);
        if (ids) setShown({ ids, button: null, focus: true });
        return ids !== null;
      },
    });
  }, [editor, ready]);

  const close = useCallback(() => setShown(null), []);
  const here = shown ? threads.filter(({ comment }) => shown.ids.includes(comment.id)) : [];
  if (!shown || (here.length === 0 && !shown.picked)) return null;
  const marks = editor.current?.comments;
  if (!marks) return null;
  return (
    <Suspense fallback={null}>
      <CommentCard key={shown.ids.join()} threads={here} picked={shown.picked} ids={shown.ids} button={shown.button} focus={shown.focus} pageKey={pageKey} actions={actions} marks={marks} onClose={close} />
    </Suspense>
  );
}
