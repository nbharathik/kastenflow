// What a typed thought is read with: the projects and tags there are, and the
// day the person's weeks start on.

import { useMemo } from "react";

import { tagsByUse } from "../../capture/tags";
import type { Reading } from "../../capture/use-thought";
import type { NoteMeta } from "../../lib/vault/types";
import { titleOf } from "./names";
import { usePrefs } from "./prefs";
import { useWorkspace } from "./store";
import { projects } from "./tree";

const projectsIn = (notes: readonly NoteMeta[]) => projects(notes).flatMap((p) => (p.project ? [{ slug: p.project, title: titleOf(p) }] : []));

let kept: { notes: readonly NoteMeta[]; tags: string[] } | null = null;
/** The tags are counted when one is first asked for, and again when the notes changed. */
function tagsIn(notes: readonly NoteMeta[]): string[] {
  if (kept?.notes !== notes) kept = { notes, tags: tagsByUse(notes) };
  return kept.tags;
}

const readingOf = (notes: readonly NoteMeta[], weekStart: number): Reading => ({
  weekStart,
  projects: projectsIn(notes),
  get tags() {
    return tagsIn(notes);
  },
});

/** For the options of `readThought`, now. */
export const readingNow = (): Reading => readingOf(useWorkspace.getState().notes, usePrefs.getState().weekStart);

export function useReading(): Reading {
  const notes = useWorkspace((s) => s.notes);
  const weekStart = usePrefs((s) => s.weekStart);
  return useMemo(() => readingOf(notes, weekStart), [notes, weekStart]);
}
