// The commands about the comments of the page in front: comment on words, go to
// the next or previous comment. The page says how; this imports almost nothing,
// as the palette is on the start-up path and the page editor is not.

import { inFront } from "../../annotations/highlight-registry";
import { useWorkspace } from "../../workspace/store";

/** A page whose words can be commented on, open in the window. */
export interface Commentable {
  /** The page's element. */
  dom: HTMLElement;
  /** Opens a card for a new comment on the words picked, or on the block the caret is in; false when there are none. */
  comment(): boolean;
  /** Opens the comment after (1) or before (-1) where the reader is; false when the page's text has none. */
  go(step: 1 | -1): boolean;
}

const open = new Set<Commentable>();

/** Registers a page; returns how to forget it. */
export function registerCommentable(entry: Commentable): () => void {
  open.add(entry);
  return () => {
    open.delete(entry);
  };
}

const say = (text: string) => useWorkspace.getState().toast(text);

function commentOn(page: Commentable | undefined): void {
  if (!page?.comment()) say(!page ? "Open a page to comment on it" : "Select some words in the page first");
}

/** "Comment on this", on the page in front. */
export const commentHere = (): void => commentOn(inFront(open)[0]);

/** The same for the page that `node` is in, as the bar over picked words asks it. */
export const commentAt = (node: Node): void => commentOn([...open].find((page) => page.dom.contains(node)));

/** "Next comment" and "Previous comment". */
export function goToComment(step: 1 | -1): void {
  const page = inFront(open)[0];
  if (!page?.go(step)) say("No open comments on this page's words");
}
