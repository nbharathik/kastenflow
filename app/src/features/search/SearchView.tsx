// Search everything: one field, its filters, and what was found page by
// page with the sentences it was found in. The words in the field are the
// whole search, filters too. The page of the chosen hit shows beside.

import "./search.css";

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { useNow } from "../../lib/flip";
import { inFocusedPane, modalOpen, modKey } from "../../lib/keys";
import { formatCount } from "../../lib/format-count";
import { useToday } from "../../lib/use-today";
import type { ReplaceScope } from "../../lib/vault/replace-types";
import { showOpenMenu } from "../../shell/open-menu";
import { selectEntry } from "../../shell/select-entry";
import { Button } from "../../ui/Button";
import { lineIcon } from "../../ui/glyph";
import { startsInField } from "../../ui/place";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { RowWindow } from "../../ui/RowWindow";
import { SearchField } from "../../ui/SearchField";
import { ErrorState } from "../../ui/States";
import { useDelayed } from "../../ui/useDelayed";
import { useListField, useListKeys, useListState, type OpenEvent } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { savedQuery } from "../collections/from-search";
import { SaveCollectionDialog } from "../collections/SaveDialog";
import { useDayQuery } from "../library/data";
import { PagesBar } from "../pick/PagesBar";
import { usePageActions } from "../pick/use-page-actions";
import { keepSearch, recentSearches } from "../workspace/overlays/palette/rows/searches";
import { openAt, searchedWords } from "../workspace/page/jump";
import { useTabId } from "../workspace/pane-context";
import { usePlaceState } from "../workspace/place-state";
import { howFrom, useWorkspace } from "../workspace/store";
import { useThings } from "../workspace/things";
import { noteAt } from "../workspace/tree";
import { OldHits, ReplaceDialog, ThingHits } from "./extras";
import { Filters } from "./Filters";
import { usePassages } from "./passages";
import { hasFilter, onlyProject, wordsOf } from "./query-edit";
import { Reader, type Spot } from "./Reader";
import { useSearchRequests } from "./request";
import { hitFrom, litWords, rowsOf } from "./rows";
import { HitRow } from "./HitRow";
import { NothingFound } from "./States";
import { useBeside } from "./use-beside";
import { PAGE, useFound } from "./use-found";
import { useMeaning } from "./use-meaning";

/** The page beside waits until typing has paused: it is a whole page to open. */
const FOLLOW_MS = 250;
/** How long after the last letter the tab keeps what it looks for. */
const KEEP_MS = 500;
/** The most hits on whiteboards and in diagrams: more are found with more words. */
const THINGS = 20;
const NO_KEYS: OpenEvent = { ctrlKey: false, metaKey: false, altKey: false, shiftKey: false };
const RECENT = "recent:";

export function SearchView({ query: saved }: { query?: string }) {
  const client = useWorkspace((s) => s.client);
  const notes = useWorkspace((s) => s.notes);
  const today = useToday();
  const tab = useTabId();
  const frame = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = usePlaceState("query", saved ?? "");
  const [open, setOpen] = usePlaceState<ReadonlySet<string>>("open", () => new Set());
  const [old, setOld] = usePlaceState("old", false);
  const [dialog, setDialog] = useState<"save" | "replace" | null>(null);

  const asked = useDayQuery(query).trim();
  const { answer, error, waiting, showMore, retry } = useFound(client, asked, notes);
  const things = useThings(client, asked, THINGS);
  const words = wordsOf(query);
  const meaning = useMeaning(asked, words);
  const hits = answer?.query === asked && answer.hits.length === 0 && meaning.hits ? meaning.hits : answer?.hits;
  const used = answer?.used ?? "";
  const passages = usePassages(client, used);
  // `version` says that more sentences were read.
  const rows = useMemo(() => rowsOf(hits ?? [], passages.of, open), [hits, passages.of, passages.version, open]);
  // Only more sentences of a page, or fewer, asked for by hand: an answer to other words is simply there.
  const still = useNow(open) === open;
  const recents = useMemo(() => (asked ? [] : recentSearches()), [asked]);
  const ids = useMemo(() => (asked ? [...rows.main, ...rows.near] : recents.map((q) => RECENT + q)), [asked, rows, recents]);

  const spotOf = useCallback(
    (id: string): Spot | null => {
      const hit = rows.of.get(id);
      if (!hit) return null;
      const first = hit.kind === "page" ? rows.of.get(`${id}#0`) : hit;
      const passage = first?.kind === "text" ? first.passage : null;
      return { path: hit.found.path, find: [...(passage ? litWords(passage) : []), ...searchedWords(used)], ...(passage ? { near: passage.text } : {}) };
    },
    [rows, used],
  );
  const beside = useBeside(frame, spotOf);
  // The page slides in and out when it was asked for by hand; one that comes with an answer is simply there.
  const byHand = useRef(false);
  useLayoutEffect(() => {
    byHand.current = false;
  });
  const { show: showBeside } = beside;
  const show = useCallback(
    (row: string | null) => {
      byHand.current = true;
      showBeside(row);
    },
    [showBeside],
  );
  const room = useCallback(() => (byHand.current ? (list.current?.parentElement ?? null) : null), []);

  const openRow = (id: string, event: OpenEvent) => {
    if (id.startsWith(RECENT)) return setQuery(id.slice(RECENT.length));
    const hit = rows.of.get(id);
    const spot = spotOf(id);
    if (!hit || !spot) return;
    if (hit.kind === "more") return setOpen((was) => new Set(hit.more === 0 ? [...was].filter((p) => p !== hit.found.path) : [...was, hit.found.path]));
    const how = howFrom(event);
    // With the page beside the list a click chooses the hit, and one more opens it. Enter always opens.
    if (beside.reading && how === "here" && !("key" in event) && beside.row !== id) return show(id);
    keepSearch(query);
    openAt(spot.path, spot, how);
  };
  // Pages are picked; on a sentence of one, a key is for its page.
  const asking = usePageActions();
  const actions = useMemo(() => {
    const pagesOf = (found: string[]) => [...new Set(found.flatMap((id) => rows.of.get(id)?.found.path ?? []))];
    return Object.fromEntries(Object.entries(asking.actions).map(([key, act]) => [key, (found: string[]) => act?.(pagesOf(found))]));
  }, [asking.actions, rows]);
  const keys = useListKeys({
    rows: ids,
    main: true,
    pickable: true,
    mayPick: (id) => rows.of.get(id)?.kind === "page",
    actions,
    onOpen: openRow,
    onPeek: (id) => {
      if (id !== null) keepSearch(query);
      show(id !== null && rows.of.has(id) ? id : null);
    },
    peek: beside.row,
    onMenu: (id, { x, y }) => {
      const row = rows.of.get(id);
      if (row) showOpenMenu({ clientX: x, clientY: y, preventDefault: () => {} }, row.found.path, row.kind === "page" ? [selectEntry(keys, id)] : undefined);
    },
    onFilter: () => focusField(),
  });
  const current = useListState(keys, (s) => s.current);
  const picked = useListState(keys, (s) => s.picked);
  const pickedNotes = useMemo(() => (picked.size === 0 ? [] : [...rows.main, ...rows.near].flatMap((id) => (picked.has(id) ? (noteAt(notes, id) ?? []) : []))), [picked, rows, notes]);
  const [chosen, setChosen] = usePlaceState<string | null>("chosen", null);
  useEffect(() => {
    setChosen(current);
  }, [current, setChosen]);
  const [enter, setEnter] = useState(false);

  const input = () => frame.current?.querySelector<HTMLInputElement>(".kasten-search-field input");
  const focusField = () => {
    input()?.focus();
    input()?.select();
  };
  const type = (next: string) => {
    setEnter(false);
    setQuery(next);
  };

  // An answer to other words starts at its first page; the same one found again, or come back to, stays where it was.
  const [startedAt, setStartedAt] = usePlaceState<string | null>("started", null);
  const answered = answer?.query ?? null;
  const first = ids[0] ?? null;
  const { follow } = beside;
  useLayoutEffect(() => {
    if (answered === null || answered === startedAt) {
      if (chosen !== null && keys.state.current === null && ids.includes(chosen)) keys.adopt({ current: chosen, place: ids.indexOf(chosen) });
      return;
    }
    setStartedAt(answered);
    keys.adopt({ current: first, place: 0 });
    if (list.current) list.current.scrollTop = 0;
    // Only as an answer comes.
  }, [answered]);
  useEffect(() => {
    if (answered === null || waiting) return;
    // Another query's row, or none yet: the page beside goes to where the keys are.
    const timer = setTimeout(() => {
      if (keys.state.peek === null || !rows.of.has(keys.state.peek)) follow(keys.state.current);
    }, FOLLOW_MS);
    return () => clearTimeout(timer);
  }, [answered, waiting, rows, follow, keys]);
  // Enter pressed before the answer was there opens what it brings.
  useEffect(() => {
    if (!enter || waiting) return;
    setEnter(false);
    if (first !== null && asked) openRow(first, { ...NO_KEYS, key: "Enter" } as OpenEvent);
  });

  // The tab keeps the words, for the day it is opened again.
  useEffect(() => {
    if (tab === null) return;
    const timer = setTimeout(() => useWorkspace.getState().setSearchQuery(tab, query.trim()), KEEP_MS);
    return () => clearTimeout(timer);
  }, [tab, query]);
  useSearchRequests((wanted) => {
    if (wanted) type(wanted);
    focusField();
  });

  const step = (by: 1 | -1) => {
    const next = hitFrom(rows, keys.state.current, by);
    if (next === null) return;
    keys.goTo(next, false);
    keys.lead();
    if (keys.state.peek === null && beside.reading) beside.show(next);
  };
  const latest = useRef({ step, focusField });
  useEffect(() => {
    latest.current = { step, focusField };
  });
  // F3 goes from hit to hit wherever the focus is in the view, also in the page beside; Ctrl+F goes to the field.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || modalOpen() || !inFocusedPane(frame.current)) return;
      const again = event.key === "F3" || ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "g");
      if (!again && !modKey(event, "f")) return;
      event.preventDefault();
      if (again) latest.current.step(event.shiftKey ? -1 : 1);
      else latest.current.focusField();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const field = useListField(keys, "grid");
  const onFieldKey = (event: KeyboardEvent) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing && waiting) {
      event.preventDefault();
      setEnter(true);
    } else field.onKeyDown(event);
  };

  const pages = new Set(hits?.map((h) => h.path)).size;
  const count = answer && asked && pages > 0 ? `${formatCount(pages)}${answer.more ? "+" : ""}` : undefined;
  const slow = useDelayed(waiting);
  const nothing = asked !== "" && !waiting && error === null && answer !== null && ids.length === 0 && !things.waiting && things.hits.length === 0;
  const spot = useMemo(() => (beside.reading && beside.row ? spotOf(beside.row) : null), [beside.reading, beside.row, spotOf]);
  const steady = useSteady(spot);
  const scope: ReplaceScope = scopeOf(query, hits?.map((h) => h.path) ?? []);

  const openSpot = useCallback(() => steady && openAt(steady.path, steady), [steady]);
  const onStep = useCallback((by: 1 | -1) => latest.current.step(by), []);
  const closeReader = useCallback(() => show(null), [show]);

  return (
    <div ref={frame} className="kasten-search">
      <ViewFrame
        title="Search"
        width="full"
        count={count}
        actions={[
          { id: "save", label: "Save as collection", icon: "bookmark", disabled: asked === "", onSelect: () => setDialog("save") },
          ...(ReplaceDialog ? [{ id: "replace", label: "Replace", icon: "edit" as const, disabled: words === "" || pages === 0, onSelect: () => setDialog("replace") }] : []),
        ]}
      >
        <div className="kasten-search-top">
          <SearchField value={query} onChange={type} placeholder="Search everything" className="kasten-search-field" input={{ ...field, onKeyDown: onFieldKey, autoFocus: startsInField(), spellCheck: false }} />
          <Filters query={query} onQuery={type}>
            {OldHits && (
              <Button tone="quiet" role="switch" aria-checked={old} className="kasten-search-old" onClick={() => setOld(!old)}>
                <span className="kasten-search-tick" aria-hidden="true" />
                Also in old versions
              </Button>
            )}
          </Filters>
        </div>
        <div className="kasten-search-body">
          <div ref={list} className="kasten-search-list" data-scroll-rows="" data-keep-scroll="found" data-slow={(slow && answer !== null) || undefined}>
            <p role="status" className="sr-only">
              {!asked ? "" : waiting ? (slow ? "Searching…" : "") : `${count ?? 0} ${pages === 1 ? "page" : "pages"} found${things.hits.length > 0 ? `, and ${things.hits.length} on whiteboards and in diagrams` : ""}`}
            </p>
            {asked && answer?.meant && (
              <p className="kasten-search-meant">
                Did you mean{" "}
                <button type="button" onClick={() => type(answer.meant!)}>
                  “{answer.meant}”
                </button>
              </p>
            )}
            {error !== null ? (
              <ErrorState title="The search did not work" message={error} onRetry={retry} />
            ) : nothing ? (
              <NothingFound
                words={words}
                filtered={hasFilter(query)}
                onClearFilters={() => type(words)}
                onOld={OldHits && !old ? () => setOld(true) : null}
                onMeaning={meaning.hits ? null : meaning.ask}
                onNew={() => void useWorkspace.getState().create({ kind: "page", title: words })}
              />
            ) : !asked ? (
              <p className="kasten-search-line">{recents.length > 0 ? "Searched lately" : "Finds words in every page, card and journal day, on whiteboards and in diagrams."}</p>
            ) : (
              slow && answer === null && <p className="kasten-search-line">Searching…</p>
            )}
            <RowList label={asked ? "Found" : "Searched lately"} keys={keys} still={still} hidden={ids.length === 0 || error !== null}>
              {!asked ? (
                recents.map((q) => <Row key={q} id={RECENT + q} title={q} mark={<IconOrEmoji icon={lineIcon("clock")} />} />)
              ) : (
                <>
                  <RowWindow ids={rows.main}>{(id) => <HitRow hit={rows.of.get(id)!} today={today} watch={passages.watch} />}</RowWindow>
                  {rows.near.length > 0 && (
                    <>
                      <h2 data-flip="close matches" className="kasten-search-line">Close matches</h2>
                      <RowWindow ids={rows.near}>{(id) => <HitRow hit={rows.of.get(id)!} today={today} watch={passages.watch} />}</RowWindow>
                    </>
                  )}
                </>
              )}
            </RowList>
            <PagesBar keys={keys} rows={pickedNotes} total={new Set(hits?.map((h) => h.path)).size} onPickAll={keys.pickAll} onClear={keys.clear} noun="page" asked={asking} />
            {answer?.more && !waiting && (
              <Button className="kasten-search-more" onClick={showMore}>
                Show {PAGE} more pages
              </Button>
            )}
            {things.hits.length > 0 && (
              <Suspense fallback={null}>
                <ThingHits hits={things.hits} />
              </Suspense>
            )}
            {OldHits && old && words && (
              <Suspense fallback={null}>
                <OldHits query={asked} />
              </Suspense>
            )}
          </div>
          {client && steady && asked && !nothing && <Reader client={client} spot={steady} onOpen={openSpot} onStep={onStep} onClose={closeReader} room={room} />}
        </div>
      </ViewFrame>
      {dialog === "save" && <SaveCollectionDialog saved={savedQuery(query)} onClose={() => setDialog(null)} />}
      {dialog === "replace" && ReplaceDialog && (
        <Suspense fallback={null}>
          <ReplaceDialog query={words} scope={scope} onClose={() => setDialog(null)} />
        </Suspense>
      )}
    </div>
  );
}

/** Where Replace looks: a project when that is the only filter, the pages found when there are others, else everywhere. */
function scopeOf(query: string, paths: string[]): ReplaceScope {
  const slug = onlyProject(query);
  if (slug) return { kind: "project", slug };
  return hasFilter(query) ? { kind: "pages", paths } : { kind: "vault" };
}

/** The same spot is the same object, so that a list read again does not jump in the page beside. */
function useSteady(spot: Spot | null): Spot | null {
  const kept = useRef(spot);
  if (JSON.stringify(kept.current) !== JSON.stringify(spot)) kept.current = spot;
  return kept.current;
}
