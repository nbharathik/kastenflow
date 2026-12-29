// The PDFs a project works with: those with a highlight that has its card in
// the project. Highlights are read once, and only for a project with such cards.

import { useEffect, useMemo } from "react";

import type { Highlight, SourceInfo } from "../../../../../lib/vault/types";
import { recentPlaces } from "../../../../sources/reader/reading-place";
import { useSources } from "../../../../sources/store";
import { useWorkspace } from "../../../../workspace/store";

export interface Paper {
  path: string;
  title: string;
  /** Where the reading stopped: "Page 7 of 12"; null when it was not opened here. */
  where: string | null;
  at: number;
}

export function papersOf(folder: string, sources: readonly SourceInfo[], highlights: Readonly<Record<string, readonly Highlight[]>>, places: ReturnType<typeof recentPlaces>): Paper[] {
  const inside = `projects/${folder}/`;
  const read = new Map(places.map((p) => [p.path, p]));
  return sources
    .filter((s) => highlights[s.path]?.some((h) => h.card?.startsWith(inside)))
    .map((s) => {
      const place = read.get(s.path);
      const where = place ? `Page ${place.page}${place.pages ? ` of ${place.pages}` : ""}` : null;
      return { path: s.path, title: s.title, where, at: place?.at ?? s.modified };
    })
    .sort((a, b) => b.at - a.at);
}

const NONE: Paper[] = [];
/** The vaults whose highlights were asked for. */
const asked = new WeakSet<object>();

export function usePapers(folder: string): readonly Paper[] {
  const client = useWorkspace((s) => s.client);
  const has = useWorkspace((s) => s.notes.some((n) => n.kind === "highlight" && n.project === folder));
  const list = useSources((s) => s.list);
  const highlights = useSources((s) => s.highlights);
  useEffect(() => {
    if (!has || !client || asked.has(client)) return;
    asked.add(client);
    void useSources.getState().loadAll();
  }, [has, client]);
  return useMemo(() => (has && list ? papersOf(folder, list, highlights, recentPlaces()) : NONE), [has, list, highlights, folder]);
}
