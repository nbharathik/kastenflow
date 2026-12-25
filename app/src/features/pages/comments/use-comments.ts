// A page's comments for the views that show them (the sections column and
// the panel's Comments tab): the page's list (comment-store.ts), placed on the
// page's words again after every change to the page, and added, answered,
// corrected, resolved and attached again through the vault's ops. The page's
// text is never touched.

import { useCallback, useMemo, type RefObject } from "react";

import type { CommentAnchor } from "../../../lib/vault/annotation-types";
import type { VaultClient } from "../../../lib/vault/types";
import { placeComment, type PageText } from "../../annotations/anchor";
import type { PageEditorHandle } from "../editor/page-handle";
import type { PlacedComment } from "./comment-groups";
import { useCommentActions, useCommentList } from "./comment-store";
import { threadsOf } from "./threads";

/** What the comments need of the open editor. */
export type CommentsEditor = Pick<PageEditorHandle, "annotationText" | "selectedWords" | "showWords" | "showSection" | "caretSection">;

/** The longest quote a comment keeps, in characters. */
export const MOST_QUOTE = 400;

export interface CommentsModel {
  /** The page they are on. */
  path: string;
  /** Null until the comments are read. An answer is with the comment it is to, not one of its own. */
  placed: PlacedComment[] | null;
  /** The page's text the comments were placed in; null until the editor is there. */
  text: PageText | null;
  /** Why the comments could not be read, if they could not. */
  error: string | null;
  /** Reads them again after an error. */
  again(): void;
  /** Adds a comment; false when it was refused (the reason is a toast). */
  add(text: string, anchor: CommentAnchor): Promise<boolean>;
  /** Answers a comment; false when it was refused. */
  reply(to: string, text: string): Promise<boolean>;
  /** Corrects the person's own words; false when it was refused. */
  edit(id: string, text: string): Promise<boolean>;
  resolve(id: string, resolved: boolean): Promise<void>;
  /** Attaches a comment to another place. */
  attach(id: string, anchor: CommentAnchor): Promise<void>;
  /** Scrolls to a comment's words in the page; false when they are not there. */
  show(item: PlacedComment): boolean;
}

interface Options {
  client: VaultClient;
  /** The open page's path (its draft path while it has none). */
  path: string;
  editor: RefObject<CommentsEditor | null>;
  /** Counts the times the editor became ready. */
  ready: number;
  /** The page's body as the editor last reported it: new words move the comments. */
  body: string;
  /** Nothing is read while this is false. */
  enabled?: boolean;
}

export function useComments({ client, path, editor, ready, body, enabled = true }: Options): CommentsModel {
  const { comments, error, again } = useCommentList(client, path, enabled);
  const actions = useCommentActions(client, path);

  // The editor is a ref, so the text is read again when it becomes ready and when the body changes.
  const text = useMemo(() => (enabled ? (editor.current?.annotationText() ?? null) : null), [editor, enabled, ready, body]);
  const placed = useMemo(() => (comments && text ? threadsOf(comments).map((thread) => ({ ...thread, place: placeComment(thread.comment.anchor, text) })) : null), [comments, text]);

  const add = useCallback(async (words: string, anchor: CommentAnchor) => (await actions.add(words, anchor)) !== null, [actions]);
  const reply = useCallback(async (to: string, words: string) => (await actions.reply(to, words)) !== null, [actions]);
  const edit = useCallback(async (id: string, words: string) => (await actions.edit(id, words)) !== null, [actions]);
  const resolve = useCallback(async (id: string, resolved: boolean) => void (await actions.resolve(id, resolved)), [actions]);
  const attach = useCallback(async (id: string, anchor: CommentAnchor) => void (await actions.attach(id, anchor)), [actions]);

  const again = useCallback(() => setRound((n) => n + 1), []);

  const show = useCallback(
    (item: PlacedComment) => {
      const range = "range" in item.place ? item.place.range : null;
      const quote = item.comment.anchor.quote;
      return range && quote ? (editor.current?.showWords(range, quote) ?? false) : false;
    },
    [editor],
  );

  return { path, placed, text, error, again, add, reply, edit, resolve, attach, show };
}
