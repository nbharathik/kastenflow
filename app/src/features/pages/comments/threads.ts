// A page's comments as threads: a comment with its answers. An answer is a
// comment with `replyTo`; whether a thread is open goes by its comment alone,
// so answers never count as open comments. One whose comment is not there (or
// a file that goes in a circle) is shown as a comment of its own.

import type { PageComment } from "../../../lib/vault/annotation-types";

export interface Thread {
  comment: PageComment;
  /** In the order they were given. */
  answers: PageComment[];
}

export function threadsOf(comments: readonly PageComment[]): Thread[] {
  const byId = new Map(comments.map((c) => [c.id, c]));
  const first = (comment: PageComment): PageComment => {
    let at = comment;
    // As many steps as there are comments: a file written by hand could go in a circle.
    for (let steps = 0; steps < comments.length; steps++) {
      const up = at.replyTo === undefined ? undefined : byId.get(at.replyTo);
      if (!up) return at;
      at = up;
    }
    return comment;
  };
  const threads = new Map<string, Thread>();
  const answers: [PageComment, string][] = [];
  for (const comment of comments) {
    const { id } = first(comment);
    if (id === comment.id) threads.set(id, { comment, answers: [] });
    else answers.push([comment, id]);
  }
  for (const [answer, id] of answers) threads.get(id)?.answers.push(answer);
  return [...threads.values()];
}

/** Whether the person wrote it, so they may correct it. */
export const isMine = (comment: PageComment): boolean => comment.author === "you";
