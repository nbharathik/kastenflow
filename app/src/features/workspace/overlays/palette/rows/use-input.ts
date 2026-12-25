// Gathers what the rows are made from: the lists of the vault, which are read
// as the box opens and never waited for, and what the core finds, asked at
// once for each key.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { dayFrom } from "../../../../../lib/dates";
import { withDays } from "../../../../../lib/day-words";
import type { FoundNotes } from "../../../../../lib/vault/search-types";
import { usePluginsVersion } from "../../../../../plugins/registry";
import { useBoards } from "../../../../boards/store";
import { useTaskRows } from "../../../../dashboard/task-rows";
import { useDiagrams } from "../../../../diagrams/store";
import { meaningApi } from "../../../../meaning/client";
import { useKeys } from "../../../../shortcuts/store";
import { useDecks } from "../../../../slides/store";
import { useSources } from "../../../../sources/store";
import { usePrefs } from "../../../prefs";
import { stampOf, useRevision } from "../../../revision";
import { useWorkspace } from "../../../store";
import { noteAt, tagCounts } from "../../../tree";
import { searchKeys } from "../../match";
import { paletteGroups } from "./index";
import type { ByMeaning, PaletteInput, PaletteList, PaletteOptions } from "./input";
import { useKeep } from "./keep";
import { prefixOf } from "./prefixes";
import { useFoundSlides } from "./slides";
import { recentSearches } from "./searches";
import { useThings } from "../../../things";
import { THINGS_ASKED } from "./things";

const FOUND = 20;
/** Longer than this is a passage somebody marked, not words to look for. */
const PICKED_MAX = 80;

/** The words picked in the page, before the box takes the focus. */
function pickedWords(): string | null {
  const words = window.getSelection()?.toString().replace(/\s+/g, " ").trim() ?? "";
  return words.length > 1 && words.length <= PICKED_MAX ? words : null;
}

/** Whether the core is asked for `q`: not for one plain letter, which half the vault holds, but for one in a script where it is a word. */
const asks = (q: string): boolean => (q.length > 1 || (q.codePointAt(0) ?? 0) > 0x24f) && !prefixOf(q);

/** The vault and its notes as they were when the box last read the to-dos. */
let tasksRead: { client: unknown; stamp: string } | null = null;

/** Reads the to-dos, unless the box has them from the same notes: only an open list keeps them up to date. */
function loadTasks(): void {
  const now = { client: useWorkspace.getState().client, stamp: stampOf(useRevision.getState().revision, ["notes"]) };
  const { rows, load } = useTaskRows.getState();
  if (rows && tasksRead?.client === now.client && tasksRead.stamp === now.stamp) return;
  tasksRead = now;
  void load();
}

/** Reads the lists the box needs that nothing has read yet. */
function loadLists(): void {
  if (!useDecks.getState().loaded) void useDecks.getState().load();
  if (!useDiagrams.getState().loaded) void useDiagrams.getState().load();
  if (useSources.getState().list === null) void useSources.getState().loadList();
  loadTasks();
}

interface Answer {
  query: string;
  notes: FoundNotes | null;
}
const NONE: Answer = { query: "", notes: null };

/** What the core finds for `q`. The last answer stays until a newer one is there; one older than what is shown is dropped. */
function useFound(q: string): Answer {
  const client = useWorkspace((s) => s.client);
  const [answer, setAnswer] = useState<Answer>(NONE);
  const asked = useRef(0);
  const shown = useRef(0);
  useEffect(() => {
    const mine = ++asked.current;
    const show = (notes: FoundNotes | null) => {
      if (mine < shown.current) return;
      shown.current = mine;
      setAnswer(notes ? { query: q, notes } : NONE);
    };
    if (!client || !asks(q)) return show(null);
    const recent = useWorkspace.getState().recent;
    client.findNotes({ query: withDays(q, dayFrom(0), usePrefs.getState().weekStart), limit: FOUND, recent }).then(show, () => show({ hits: [], meant: null, more: false }));
  }, [client, q]);
  return answer;
}

/** Everything the box lists for `query`. */
export function usePaletteInput(query: string, options: PaletteOptions = {}): PaletteList {
  const { meaning = meaningApi } = options;
  const [atOpen] = useState(() => ({ picked: options.picked === undefined ? pickedWords() : options.picked, searches: recentSearches(), now: Date.now() }));
  const q = query.trim();
  const notes = useWorkspace((s) => s.notes);
  const recent = useWorkspace((s) => s.recent);
  const open = useWorkspace((s) => s.place.path ?? null);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const diagrams = useDiagrams((s) => s.list);
  const sources = useSources((s) => s.list);
  const tasks = useTaskRows((s) => s.rows);
  const answer = useFound(q);
  const slides = useFoundSlides(useWorkspace((s) => s.client), q, asks(q));
  const things = useThings(useWorkspace((s) => s.client), prefixOf(q) ? "" : q, THINGS_ASKED).hits;
  const keep = useKeep(query);
  // Commands of a plugin turned on or off, and keys changed, while the box is open.
  const plugins = usePluginsVersion();
  const keymap = useKeys((s) => s.keymap);

  useEffect(() => {
    loadLists();
  }, []);
  // Titles are put in lower case, and tags counted, once for each list of notes: as the box opens, not on the first key.
  useEffect(() => {
    const id = setTimeout(() => {
      searchKeys(notes);
      tagCounts(notes);
    }, 0);
    return () => clearTimeout(id);
  }, [notes]);

  const [byMeaning, setByMeaning] = useState<ByMeaning | null>(null);
  const ask = useCallback(
    (about: string) => {
      setByMeaning({ query: about, found: null, error: null });
      const set = (part: Partial<ByMeaning>) => setByMeaning((m) => (m?.query === about ? { ...m, ...part } : m));
      meaning.search(about, 12).then(
        (found) => set({ found }),
        (err: unknown) => set({ error: err instanceof Error ? err.message : String(err) }),
      );
    },
    [meaning],
  );
  // Typing on goes back to the usual rows, also when the same words are typed again.
  useEffect(() => {
    setByMeaning((m) => (m && m.query !== q ? null : m));
  }, [q]);

  const groups = useMemo(() => {
    const input: PaletteInput = {
      ...atOpen, query, notes, boards, decks, diagrams, sources, tasks, recent, open,
      here: open ? noteAt(notes, open) : undefined,
      found: answer.notes,
      foundFor: answer.query,
      slides,
      things,
      keep,
      meaning: byMeaning,
      askMeaning: meaning.available() ? ask : undefined,
    };
    return paletteGroups(input);
    // `plugins` and `keymap` are read by the commands' rows.
  }, [atOpen, query, notes, boards, decks, diagrams, sources, tasks, recent, open, answer, slides, things, byMeaning, meaning, ask, keep, plugins, keymap]);
  return { groups, pending: asks(q) && answer.query !== q, meant: answer.query === q ? (answer.notes?.meant ?? null) : null };
}
