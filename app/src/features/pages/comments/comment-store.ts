// A page's comments, read once for everything in the window that shows them:
// the lines under the words, the card beside them, the sections column and the
// panel, in every pane the page is open in. What one of them changes the
// others show at once. A page is known by its client and its path, so no page
// ever shows another's; when nothing shows it any more its list is let go.

import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import type { CommentAnchor, PageComment } from "../../../lib/vault/annotation-types";
import type { VaultClient } from "../../../lib/vault/types";
import { useStamp } from "../../workspace/revision";
import { useWorkspace } from "../../workspace/store";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface CommentList {
  /** Null until the comments are read. */
  comments: PageComment[] | null;
  /** Why they could not be read, if they could not. */
  error: string | null;
}

const NOTHING: CommentList = { comments: null, error: null };

class PageList {
  private now = NOTHING;
  private readonly listeners = new Set<() => void>();
  /** The reading under way, and what was changed since it began, which its answer may not have yet. */
  private reading: { stamp: string; changed: Map<string, PageComment> } | null = null;

  constructor(
    private readonly client: VaultClient,
    private readonly path: string,
  ) {}

  readonly get = () => this.now;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size > 0) return;
      // Nothing shows it: another page may have this path by the time something does.
      this.now = NOTHING;
      this.reading = null;
    };
  };

  private set(next: CommentList): void {
    this.now = next;
    for (const listener of [...this.listeners]) listener();
  }

  /** Reads the comments as of `stamp`; all who ask while that is under way share it. */
  read(stamp: string): void {
    if (this.reading?.stamp === stamp) return;
    const mine = { stamp, changed: new Map<string, PageComment>() };
    this.reading = mine;
    // Through a promise, so a client without the call is an error shown, not a crash.
    Promise.resolve()
      .then(() => this.client.comments(this.path))
      .then(
        (list) => {
          if (this.reading !== mine) return;
          this.reading = null;
          this.set({ comments: [...mine.changed.values()].reduce(withComment, list), error: null });
        },
        (err: unknown) => {
          if (this.reading !== mine) return;
          this.reading = null;
          this.set({ ...this.now, error: errorText(err) });
        },
      );
  }

  /** Takes in a comment as the vault now has it. */
  put(comment: PageComment): void {
    this.reading?.changed.set(comment.id, comment);
    this.set({ ...this.now, comments: withComment(this.now.comments ?? [], comment) });
  }
}

function withComment(list: readonly PageComment[], comment: PageComment): PageComment[] {
  return list.some((c) => c.id === comment.id) ? list.map((c) => (c.id === comment.id ? comment : c)) : [...list, comment];
}

const lists = new WeakMap<VaultClient, Map<string, PageList>>();

function listOf(client: VaultClient, path: string): PageList {
  let pages = lists.get(client);
  if (!pages) lists.set(client, (pages = new Map()));
  let list = pages.get(path);
  if (!list) pages.set(path, (list = new PageList(client, path)));
  return list;
}

/** The comments of the page at `path`, read again after every change to the vault's comments, and by `again` when that failed. Nothing is read while `enabled` is false. */
export function useCommentList(client: VaultClient, path: string, enabled = true): CommentList & { again(): void } {
  const stamp = useStamp("annotations");
  const list = listOf(client, path);
  const now = useSyncExternalStore(list.subscribe, list.get);
  useEffect(() => {
    if (enabled) list.read(stamp);
  }, [list, stamp, enabled]);
  const again = useCallback(() => list.read(stamp), [list, stamp]);
  return { ...(enabled ? now : NOTHING), again };
}

/** What can be done to a page's comments. Each gives the comment as it is now, or null when it was refused (the reason is a notice). */
export interface CommentActions {
  add(text: string, anchor: CommentAnchor): Promise<PageComment | null>;
  reply(to: string, text: string): Promise<PageComment | null>;
  edit(id: string, text: string): Promise<PageComment | null>;
  /** Settles a comment (with a notice that can undo it), or opens it again. */
  resolve(id: string, resolved: boolean): Promise<PageComment | null>;
  /** Attaches a comment to another place. */
  attach(id: string, anchor: CommentAnchor): Promise<PageComment | null>;
}

function actionsFor(client: VaultClient, path: string): CommentActions {
  const list = listOf(client, path);
  const kept = async (work: () => Promise<PageComment>): Promise<PageComment | null> => {
    try {
      const comment = await work();
      list.put(comment);
      return comment;
    } catch (err) {
      useWorkspace.getState().toast(errorText(err), "failed");
      return null;
    }
  };
  /** Settles it or opens it again as a step of the window's undo: a failure is the step's to say. */
  const turn = async (id: string, resolved: boolean) => {
    list.put(await client.resolveComment(path, id, resolved));
    return true;
  };
  const isSettled = async (id: string) => Boolean((await client.comments(path)).find((c) => c.id === id)?.resolved);
  return {
    add: (text, anchor) => kept(() => client.addComment(path, { anchor, text })),
    reply: (to, text) => kept(() => client.replyComment(path, to, text)),
    edit: (id, text) => kept(() => client.editComment(path, id, text)),
    resolve: async (id, resolved) => {
      const done = await kept(() => client.resolveComment(path, id, resolved));
      if (done && resolved) {
        useWorkspace.getState().toast("Comment resolved", {
          label: "Undo",
          run: () => turn(id, false),
          fits: () => isSettled(id),
          again: () => turn(id, true),
          fitsAgain: async () => !(await isSettled(id)),
        });
      }
      return done;
    },
    attach: (id, anchor) => kept(() => client.reanchorComment(path, id, anchor)),
  };
}

export const useCommentActions = (client: VaultClient, path: string): CommentActions => useMemo(() => actionsFor(client, path), [client, path]);
