// The words of a comment being written on a highlight, which are never thrown
// away: they are a draft from the first letter until the vault has them. A box
// that closes for any reason saves them; what could not be saved is said, can
// be tried again and copied, and stands in the box when it is opened anew.

import { useEffect, useRef, useState } from "react";

import { useWorkspace } from "../workspace/store";

/** What is written and not saved yet, by what it is written on. It lasts as long as the window. */
const drafts = new Map<string, string>();

/** The words waiting for a box, if any. */
export const draftOf = (key: string): string | undefined => drafts.get(key);

/** Saves the words. False, null or an error means that they were not saved. */
export type SaveComment = (text: string) => unknown;

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

export interface CommentKeeper {
  /** What the box shows as it opens: the draft left behind, or else what is saved. */
  readonly start: string;
  /** Takes what the box holds now. */
  write(text: string): void;
  /** Saves what was written, if that is not what is saved already. False when it could not be; the words then wait, and that is said. */
  keep(): Promise<boolean>;
}

interface Options {
  /** What the words are written on. */
  key: string;
  /** The comment as it is saved. */
  saved: string;
  save: SaveComment;
  /** The words are for a new highlight each time: while they are being saved they do not stand in the next box. */
  fresh?: boolean;
}

export function commentKeeper({ key, saved, save, fresh = false }: Options): CommentKeeper {
  let kept = saved.trim();
  let now = drafts.get(key) ?? saved;
  let running: { text: string; done: Promise<boolean> } | null = null;

  const attempt = async (text: string): Promise<boolean> => {
    // What the failing call says by itself is told once, with the words.
    const heard = new Set(useWorkspace.getState().toasts.map((t) => t.id));
    let why = "";
    if (fresh && drafts.get(key) === text) drafts.delete(key);
    try {
      const answer = await save(text.trim());
      if (answer !== false && answer !== null) {
        kept = text.trim();
        if (drafts.get(key) === text) drafts.delete(key);
        return true;
      }
    } catch (err) {
      why = message(err);
    }
    const { toasts, dismiss, toast } = useWorkspace.getState();
    for (const own of toasts.filter((t) => t.failed && !heard.has(t.id) && !t.text.startsWith(FAILED))) {
      why ||= own.text;
      dismiss(own.id);
    }
    // Another box may hold words of its own by now; these then wait in the notice alone.
    const alone = fresh && drafts.has(key);
    if (!drafts.has(key)) drafts.set(key, text);
    toast(FAILED, {
      failed: true,
      details: `${why ? `${why}\n\n` : ""}What you wrote:\n${text.trim()}`,
      // Words written or saved since are newer: these are not put over them.
      again: () => (alone || drafts.get(key) === text ? attempt(text) : undefined),
    });
    return false;
  };

  return {
    start: now,
    write(text) {
      now = text;
      if (text.trim() === kept && !running) drafts.delete(key);
      else drafts.set(key, text);
    },
    keep() {
      const text = now;
      if (running?.text === text) return running.done;
      if (!running && text.trim() === kept) {
        drafts.delete(key);
        return Promise.resolve(true);
      }
      // One after the other, so that the last words written are the ones that stay.
      const done = running ? running.done.then(() => (text.trim() === kept ? true : attempt(text))) : attempt(text);
      const mine = { text, done };
      running = mine;
      void done.finally(() => {
        if (running === mine) running = null;
      });
      return done;
    },
  };
}

const FAILED = "Could not save your comment. The words are kept";

/** Calls `leave` when what is being written may go: the window is hidden or closed, the tab is hidden, or the box is taken away. */
export function useLeaving(leave: () => void): void {
  const latest = useRef(leave);
  latest.current = leave;
  useEffect(() => {
    const hidden = () => document.hidden && latest.current();
    const gone = () => latest.current();
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", gone);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", gone);
      latest.current();
    };
  }, []);
}

/** A comment's text for a box on a highlight that is there already: saved as the box is left, however that happens. */
export function useComment(options: Options): { text: string; write(text: string): void; keep(): Promise<boolean> } {
  const save = useRef(options.save);
  save.current = options.save;
  const [keeper] = useState(() => commentKeeper({ ...options, save: (text) => save.current(text) }));
  const [text, setText] = useState(keeper.start);
  useLeaving(() => void keeper.keep());
  return {
    text,
    write: (next) => {
      setText(next);
      keeper.write(next);
    },
    keep: keeper.keep,
  };
}
