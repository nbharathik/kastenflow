// The places the person was working in last, to go on with: where they typed,
// and the PDFs they are reading. Where nothing was typed on this computer yet,
// the pages they opened last.

import { useEffect, useMemo, useState } from "react";

import type { NoteMeta } from "../../../../lib/vault/types";
import { lineIcon } from "../../../../ui/glyph";
import { useBoards } from "../../../boards/store";
import { useDiagrams } from "../../../diagrams/store";
import { useDecks } from "../../../slides/store";
import { recentPlaces } from "../../../sources/reader/reading-place";
import { useSources } from "../../../sources/store";
import { iconOf, titleOf } from "../../../workspace/names";
import { openAt } from "../../../workspace/page/jump";
import { useWorkspace, type OpenHow } from "../../../workspace/store";
import { noteAt, treeOf } from "../../../workspace/tree";
import { lastPlaces, type LastPlace } from "./last-places";

export interface GoOn {
  path: string;
  title: string;
  icon: string | null;
  /** Where in it: "under Methods: the second sample"; empty where there is no telling. */
  where: string;
  at: number;
  /** Opens it at the spot. */
  open(how?: OpenHow): void;
}

/** What a project holds, and PDFs, which lie outside of them. */
const belongs = (path: string) => path.startsWith("projects/") || /\.pdf$/i.test(path);

/** How many are offered. */
export const GO_ON = 5;

/** The spot in words. */
export function whereOf({ heading, words }: Pick<LastPlace, "heading" | "words">): string {
  if (!heading) return words ?? "";
  return words ? `under ${heading}: ${words}` : `under ${heading}`;
}

export interface Known {
  notes: readonly NoteMeta[];
  /** Whiteboards, decks, diagrams and PDFs by path. */
  files: ReadonlyMap<string, { title: string; icon: string }>;
  reading: ReturnType<typeof recentPlaces>;
  /** Pages opened lately, newest first. */
  opened: readonly string[];
}

const openPath = (path: string) => (how?: OpenHow) => useWorkspace.getState().openPath(path, how);
const ofNote = (note: NoteMeta, where: string, at: number, open = openPath(note.path)): GoOn => ({ path: note.path, title: titleOf(note), icon: iconOf(note), where, at, open });

export function goOnOf(places: readonly LastPlace[], { notes, files, reading, opened }: Known): GoOn[] {
  const typed = places.flatMap((place): GoOn[] => {
    // A page that was moved is found by its id.
    const note = noteAt(notes, place.path) ?? (place.id ? treeOf(notes).byId.get(place.id) : undefined);
    const { heading, nth } = place;
    if (note) return [ofNote(note, whereOf(place), place.at, heading ? (how) => openAt(note.path, { heading, nth }, how) : undefined)];
    const file = files.get(place.path);
    return file ? [{ path: place.path, ...file, where: whereOf(place), at: place.at, open: openPath(place.path) }] : [];
  });
  const read = reading.flatMap(({ path, page, pages, at }): GoOn[] => {
    const file = files.get(path);
    // The first page was only looked at, and the last one is the end.
    if (!file || page < 2 || (pages > 0 && page >= pages)) return [];
    return [{ path, ...file, where: pages > 0 ? `page ${page} of ${pages}` : `page ${page}`, at, open: openPath(path) }];
  });
  const own = [...typed, ...read].filter((one) => belongs(one.path)).sort((a, b) => b.at - a.at);
  const all = own.length > 0 ? own : opened.flatMap((path) => (noteAt(notes, path) ? [ofNote(noteAt(notes, path)!, "", noteAt(notes, path)!.modified)] : []));
  return all.filter((one, i) => belongs(one.path) && all.findIndex((o) => o.path === one.path) === i).slice(0, GO_ON);
}

/** Read as the page is shown: nothing is typed elsewhere in the window while it is in front. */
export function useGoOn(): readonly GoOn[] {
  const vault = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const opened = useWorkspace((s) => s.recent);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  const sources = useSources((s) => s.list);
  const [reading, setReading] = useState(recentPlaces);
  const places = useMemo(() => (vault ? lastPlaces() : []), [vault]);
  useEffect(() => void setReading(recentPlaces()), [vault]);
  useEffect(() => {
    if (reading.length > 0 && useSources.getState().list === null) void useSources.getState().loadList();
  }, [reading]);
  return useMemo(() => {
    const files = new Map<string, { title: string; icon: string }>();
    for (const b of boards) files.set(b.path, { title: b.title, icon: lineIcon("board") });
    for (const d of decks) files.set(d.path, { title: d.title, icon: lineIcon("present") });
    for (const d of diagrams) files.set(d.path, { title: d.title, icon: lineIcon("diagram") });
    for (const s of sources ?? []) files.set(s.path, { title: s.title, icon: lineIcon("book") });
    return goOnOf(places, { notes, files, reading, opened });
  }, [places, notes, boards, decks, diagrams, sources, reading, opened]);
}
