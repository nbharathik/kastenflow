// Notes captured on the phone: each arrives as a file of its own under
// `inbox/web/` (packages/web-viewer/README.md), at a time that has nothing to
// do with when it was written. So which ones are new is told by which were
// there when the Inbox was last looked at, not by a date. That is kept with
// the window's other conveniences for this vault, never in the vault.

import { useEffect, useMemo, useState } from "react";

import type { NoteMeta } from "../../lib/vault/types";
import { names } from "../workspace/saved";
import { keep, kept } from "../workspace/vault-window";

const FOLDER = "inbox/web/";
/** Open this long, the Inbox was looked at and not only passed through. */
const LOOKED_MS = 1000;
/** As much of an id as is kept: the end of a ULID, which is chance, so that thousands stay small. */
const KEPT_LETTERS = 10;

export const isFromPhone = (note: Pick<NoteMeta, "path">): boolean => note.path.startsWith(FOLDER);

const markOf = (note: Pick<NoteMeta, "id" | "path">): string => (note.id || note.path).slice(-KEPT_LETTERS);

/** What tells the phone's captures among `cards` apart. */
export const phoneMarks = (cards: readonly Pick<NoteMeta, "id" | "path">[]): string[] => cards.filter(isFromPhone).map(markOf);

/** How many of `marks` were not there before. */
export const newIn = (marks: readonly string[], seen: ReadonlySet<string>): number => marks.reduce((n, mark) => (seen.has(mark) ? n : n + 1), 0);

/** "3 captured on the go". */
export const capturedWords = (n: number): string => `${n.toLocaleString()} captured on the go`;

/** Those that were there at the last look; none for a vault last used before this was kept. */
const seenBefore = (): ReadonlySet<string> => new Set(names(kept()?.phoneSeen));

/** How many of the phone's captures came in since the Inbox was last looked at. The number stays while the Inbox is open, and grows with what arrives. */
export function useNewFromPhone(cards: readonly NoteMeta[]): number {
  const [seen, setSeen] = useState(seenBefore);
  const marks = useMemo(() => phoneMarks(cards), [cards]);
  // Shown again after another tab was in front: a new look.
  useEffect(() => {
    setSeen(seenBefore());
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => {
      const before = seenBefore();
      // Only what is still there is kept, so the list never outgrows the Inbox.
      if (marks.length !== before.size || newIn(marks, before) > 0) keep({ phoneSeen: marks });
    }, LOOKED_MS);
    return () => clearTimeout(timer);
  }, [marks]);
  return useMemo(() => newIn(marks, seen), [marks, seen]);
}
