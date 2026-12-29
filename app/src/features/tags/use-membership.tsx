// What a tag database does to take pages in: the add (from a drop or the
// picker), the picker's state, and the pages shown although the view's
// filters would hide them. A page made or put here never vanishes under the
// person's hands: it stays, with a word why, until the view is left. The Tag
// Database and a database inside a page share it.

import { createContext, useCallback, useEffect, useMemo, useState } from "react";

import type { NoteMeta, TagSchema, TagView } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { landInTag } from "./drop-land";
import type { DropSpot } from "./drop-place";
import { describe, fieldOf, fieldsOf } from "./filter/conditions";
import { passes } from "./match";
import { addPagesToTag, hiddenBy } from "./membership";
import { titlesOf } from "./titles";

/** Told the path of each note a view makes, so the database can keep it in sight. */
export const NOT_KEPT = (_path: string): void => {};
export const MadeContext = createContext<(path: string) => void>(NOT_KEPT);

export interface Membership {
  /** Adds the tag to these pages (a drop's, or the picker's). */
  add(paths: string[], spot?: DropSpot): void;
  picking: boolean;
  setPicking(open: boolean): void;
  /** The pages shown although the view's filters hide them. */
  revealed: readonly string[];
  hideRevealed(): void;
  /** A note was made in the view: it is shown whether or not the filters let it through. */
  made(path: string): void;
}

export function useTagMembership(tag: string, view: TagView, schema: TagSchema | null, folder: string | null): Membership {
  const [picking, setPicking] = useState(false);
  const [revealed, setRevealed] = useState<readonly string[]>([]);
  // Another view is another list: what was held here is that view's own business now.
  useEffect(() => {
    setRevealed((was) => (was.length === 0 ? was : []));
  }, [tag, view.name]);
  const made = useCallback(
    (path: string) => {
      const { notes } = useWorkspace.getState();
      const note = notes.find((n) => n.path === path);
      if (note && hiddenBy([note], { tag, view, schema, folder }, notes).length > 0) setRevealed((was) => [...was, path]);
    },
    [tag, view, schema, folder],
  );
  const add = useCallback(
    (paths: string[], spot?: DropSpot) => {
      const destination = { tag, view, schema, folder, reveal: (hidden: readonly string[]) => setRevealed((was) => [...new Set([...was, ...hidden])]) };
      void (spot ? landInTag(paths, spot, destination) : addPagesToTag(paths, destination));
    },
    [tag, view, schema, folder],
  );
  const hideRevealed = useCallback(() => setRevealed([]), []);
  return useMemo(() => ({ add, picking, setPicking, revealed, hideRevealed, made }), [add, picking, revealed, hideRevealed, made]);
}

/** `shown` and, after them, the revealed pages among `tagged` that it does not list. */
export function withRevealed(shown: NoteMeta[], tagged: readonly NoteMeta[], revealed: readonly string[]): NoteMeta[] {
  if (revealed.length === 0) return shown;
  const listed = new Set(shown.map((n) => n.path));
  const more = tagged.filter((n) => revealed.includes(n.path) && !listed.has(n.path));
  return more.length === 0 ? shown : [...shown, ...more];
}

/** The filters a note does not pass, as sentences. */
export function missed(note: NoteMeta, view: TagView, schema: TagSchema | null, notes: readonly NoteMeta[]): string[] {
  const fields = fieldsOf(schema, view);
  const titles = titlesOf(notes);
  return (view.filter ?? []).flatMap((f) => {
    const field = fieldOf(fields, view, f.key);
    return passes(note, f, field.def, undefined, titles) ? [] : [describe(field, f, notes)];
  });
}

interface RevealedLineProps {
  /** The notes shown although the filters hide them. */
  notes: readonly NoteMeta[];
  view: TagView;
  schema: TagSchema | null;
  onHide(): void;
}

/** "Showing 2 pages this view’s filters hide", why, and a way to stop. */
export function RevealedLine({ notes, view, schema, onHide }: RevealedLineProps) {
  const count = notes.length;
  if (count === 0) return null;
  const why = [...new Set(notes.flatMap((n) => missed(n, view, schema, useWorkspace.getState().notes)))];
  return (
    <p className="kasten-tag-revealed" role="status">
      <span>
        Showing {count} added {count === 1 ? "page" : "pages"} that this view’s filters hide.
      </span>
      {why.length > 0 && <span>The view asks for: {why.join(view.filter_mode === "any" ? " or " : ", ")}.</span>}
      <button type="button" className="kasten-tagdb-button" onClick={onHide}>
        Hide {count === 1 ? "it" : "them"} again
      </button>
    </p>
  );
}
