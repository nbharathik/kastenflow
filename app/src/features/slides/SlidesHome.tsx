import { type DragEvent, type KeyboardEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useCalmOrder } from "../../lib/calm-order";
import { useKeptList } from "../../lib/kept-list";
import { useWidth } from "../../lib/use-width";
import type { DeckInfo } from "../../lib/vault/types";
import { PointMenu } from "../../shell/PointMenu";
import { EmptyState, ErrorState } from "../../ui/States";
import { useListKeys } from "../../ui/useListKeys";
import { ViewFrame } from "../../ui/ViewFrame";
import { Loading } from "../../ui/Wait";
import { dragNotes } from "../workspace/drag";
import { usePaneId } from "../workspace/pane-context";
import { usePrefs } from "../workspace/prefs";
import { howFrom, useWorkspace } from "../workspace/store";
import { projects as projectsOf } from "../workspace/tree";
import { duplicateDecks, moveDecks, openBeside, tell, trashDecks } from "./deck-bulk";
import { renameDeck } from "./deck-actions";
import { deckMenu, type DeckDeeds } from "./deck-menu";
import { findDeckNotes, openDeckNotes } from "./deck-notes";
import { type DeckSort, sortDecks, writeSort } from "./deck-sort";
import { DeckGrid } from "./DeckGrid";
import { DeckPickBar } from "./DeckPickBar";
import { DeckTools } from "./DeckTools";
import { type DeckView, readHomeSort, readView, writeView } from "./home-prefs";
import { KEPT_DECKS } from "./kept-decks";
import { NewDeck } from "./NewDeck";
import { NewDeckButton } from "./NewDeckButton";
import { continueDeck, deckTabs } from "./return-to-slides";
import { shelfOf } from "./shelf";
import { useDecks } from "./store";
import { useDeckFind } from "./use-deck-find";
import "./home.css";

const failed = (error: unknown) => useWorkspace.getState().toast(error instanceof Error ? error.message : String(error), "failed");

const pathOf = (deck: DeckInfo) => deck.path;

const start = () => useDecks.setState({ creating: true, draftProject: null });

/** The Slides view: every deck once, the one edited last first, as cards or rows, found by words and by project, and the ways to start one. */
export function SlidesHome() {
  const client = useWorkspace((s) => s.client);
  const read = useDecks((s) => (s.loaded && (s.of === undefined || s.of === client) ? s.list : null));
  // The page is there in its first frame, as it was last time.
  const live = useMemo(() => read && sortDecks(read, "recent"), [read]);
  const { items: list, total, state: known } = useKeptList(live, { ...KEPT_DECKS, vault: client?.label ?? null });
  const problem = useDecks((s) => s.failed);
  const creating = useDecks((s) => s.creating);
  const draftProject = useDecks((s) => s.draftProject);
  const notes = useWorkspace((s) => s.notes);
  const layout = useWorkspace((s) => s.layout);
  const [sort, setSort] = useState<DeckSort>(readHomeSort);
  const [view, setView] = useState<DeckView>(readView);
  const [fromPage, setFromPage] = useState(false);
  const [naming, setNaming] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const width = useWidth(box);
  const shelf = useMemo(() => shelfOf(width), [width]);
  // With the view in two panes, the window opens once, over the one in use.
  const inUse = usePaneId() === layout.focus;
  useEffect(() => void useDecks.getState().load(), []);

  const allProjects = useMemo(() => projectsOf(notes).flatMap((note) => (note.project ? [{ key: note.project, title: note.title }] : [])), [notes]);
  const titles = useMemo(() => new Map(allProjects.map(({ key, title }) => [key, title])), [allProjects]);
  const find = useDeckFind({ list, notes, titles });
  const sorted = useMemo(() => sortDecks(find.found, sort), [find.found, sort]);
  // The decks never move while somebody aims at one: a new order waits until the pointer and the keyboard have left them.
  const { rows: shown, section } = useCalmOrder(sorted, pathOf, `${find.asked} ${sort}`);
  const byPath = useMemo(() => new Map(shown.map((deck) => [deck.path, deck])), [shown]);
  const rows = useMemo(() => shown.map((deck) => deck.path), [shown]);
  const open = useMemo(() => new Set(deckTabs(layout).map((tab) => tab.path)), [layout]);

  const trash = async (paths: readonly string[]) => {
    const { client, trash: trashOne } = useWorkspace.getState();
    if (paths.length === 1) return void trashOne(paths[0]!);
    if (client) tell(await trashDecks(client, paths.flatMap((path) => byPath.get(path) ?? [])));
  };
  const keys = useListKeys({
    rows,
    layout: view === "list" ? "list" : "gallery",
    columns: view === "list" ? 1 : shelf.columns,
    main: true,
    pickable: true,
    onOpen: (path, event) => continueDeck(path, howFrom(event)),
    // A deck opens beside in a pane of its own, which stays: there is no page that follows the keys.
    onTick: openBeside,
    onNew: start,
    onFilter: () => tools.current?.querySelector("input")?.focus(),
    onMenu: (path, at) => setMenu({ path, ...at }),
    textOf: (path) => byPath.get(path)?.title ?? "",
    actions: {
      trash: (paths) => void trash(paths).catch(failed),
      ...(allProjects.length > 0
        ? {
            move: (paths: string[]) => {
              if (keys.state.picked.size === 0) keys.pick(paths[0]!);
              setMoving(true);
            },
          }
        : {}),
    },
  });

  const onNamed = useCallback((info: DeckInfo, title: string | null) => {
    setNaming(null);
    const { client } = useWorkspace.getState();
    if (!client || !title?.trim() || title.trim() === info.title) return;
    renameDeck(client, info.path, title).then(() => useDecks.getState().load(), failed);
  }, []);
  const onMenu = useCallback((path: string, at: { x: number; y: number }) => setMenu({ path, ...at }), []);
  // One of the picked decks takes them all along.
  const onDrag = useCallback((path: string, event: DragEvent) => dragNotes(event, keys.state.picked.has(path) ? keys.subjects() : [path]), [keys]);

  const newDeck = useMemo(
    () => (
      <NewDeckButton
        onDesigns={start}
        onPages={() => {
          setFromPage(true);
          start();
        }}
      />
    ),
    [],
  );
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "n" || creating) return;
    // Before the app's own Ctrl+N, which makes a page.
    event.preventDefault();
    start();
  };

  const asked = menu ? byPath.get(menu.path) : undefined;
  return (
    <div className="flex min-h-full flex-col" onKeyDown={onKeyDown}>
      <ViewFrame title="Slides" count={total || undefined} aside={newDeck} className="pb-6">
        <div ref={box}>
          {problem !== null && known === "none" ? (
            <ErrorState title="The decks could not be read" message={problem} onRetry={() => void useDecks.getState().load()} />
          ) : (
            <Loading when={known === "none"} label="Reading the decks" shape="cards">
              {list.length === 0 ? (
                <EmptyState icon="present" title="No decks yet" action={{ label: "New deck", run: start, keys: "C" }} />
              ) : (
                <>
                  <DeckTools
                    row={tools}
                    keys={keys}
                    find={find}
                    sort={sort}
                    onSort={(next) => {
                      setSort(next);
                      writeSort(next);
                    }}
                    view={view}
                    onView={(next) => {
                      setView(next);
                      writeView(next);
                    }}
                  />
                  {shown.length === 0 ? (
                    <EmptyState title={find.words.trim() ? `No deck is called “${find.words.trim()}”` : "No deck is like that"} action={{ label: "Show all", run: find.showAll }} />
                  ) : (
                    <div ref={section}>
                      <DeckGrid decks={shown} keys={keys} view={view} shelf={shelf} projects={titles} open={open} naming={naming} onNamed={onNamed} onMenu={onMenu} onDrag={onDrag} />
                    </div>
                  )}
                </>
              )}
            </Loading>
          )}
        </div>
      </ViewFrame>
      <DeckPickBar keys={keys} byPath={byPath} projects={allProjects} moving={moving} onMoving={setMoving} />
      {menu && asked && (
        <PointMenu
          x={menu.x}
          y={menu.y}
          label={`More for ${asked.title}`}
          onClose={() => setMenu(null)}
          items={deckMenu(asked, { starred: usePrefs.getState().favourites.includes(asked.path), hasNotes: findDeckNotes(asked.path, asked.title, notes) !== null, projects: allProjects }, deedsFor(asked, () => setNaming(asked.path)))}
        />
      )}
      {creating && inUse && (
        <NewDeck
          key={draftProject ?? ""}
          fromPage={fromPage}
          onClose={() => {
            setFromPage(false);
            useDecks.setState({ creating: false, draftProject: null });
          }}
        />
      )}
    </div>
  );
}

/** What the menu of one deck does. */
function deedsFor(deck: DeckInfo, rename: () => void): DeckDeeds {
  const { client, trash } = useWorkspace.getState();
  return {
    open: (how) => continueDeck(deck.path, how),
    beside: () => openBeside([deck.path]),
    notes: () => void openDeckNotes(deck.path, deck.title).catch(failed),
    star: () => usePrefs.getState().toggleFavourite(deck.path),
    rename,
    duplicate: () => client && void duplicateDecks(client, [deck]).then(tell, failed),
    move: (project, where) => client && void moveDecks(client, [deck], project, where).then(tell, failed),
    trash: () => void trash(deck.path),
  };
}
