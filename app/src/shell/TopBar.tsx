import { useCallback, useRef, useState, type MouseEvent } from "react";

import { mapKey } from "../features/boards/map-sync";
import { useBoards } from "../features/boards/store";
import { useSourceTitle } from "../features/sources/store";
import { isDraft } from "../features/workspace/drafts";
import { iconOf, titleOf } from "../features/workspace/names";
import { usePrefs } from "../features/workspace/prefs";
import { howFrom, useWorkspace } from "../features/workspace/store";
import { activeTab, type Pane, type ViewId } from "../features/workspace/tabs";
import { ancestors, movable, noteAt, projects } from "../features/workspace/tree";
import { useShell } from "../lib/store";
import type { NoteMeta } from "../lib/vault/types";
import { keyTitle } from "../features/shortcuts/store";
import { JournalActions, JournalCrumbs } from "../features/journal/JournalBar";
import { ProjectJournalButton } from "../features/journal/project/JournalButton";
import { AskAiButton } from "../features/chat/panels/AskAiButton";
import { journalPath } from "../features/journal/feed";
import { isoDay } from "../lib/dates";
import { AutonomousMark } from "./AutonomousMark";
import { BoardActions, BoardCrumbs } from "./BoardBar";
import { useSmartLayout, useSmartPage } from "../features/pages/present/actions";
import { Button, IconButton } from "../ui/Button";
import { Icon } from "../ui/Icon";
import { useAfter } from "../ui/Wait";
import { IconOrEmoji } from "../ui/IconOrEmoji";
import { lineIcon } from "../ui/glyph";
import { Menu } from "./Menu";
import { pageMenuEntries } from "./page-menu";
import { findNav } from "./nav";
import { openMenuHandlers } from "./open-menu";
import { PageOpensMenu, useAskedPageOpens } from "./PageOpens";

const iconButton = "ui-icon-btn";

const STATUS = { saved: "Saved", edited: "Edited", saving: "Saving…", failed: "Not saved" } as const;

/** Above each pane's view: back and forward, where you are, and the page's actions. */
export function TopBar({ pane, first }: { pane: Pane; first: boolean }) {
  const tab = activeTab(pane);
  const place = tab.place;
  const notes = useWorkspace((s) => s.notes);
  const panes = useWorkspace((s) => s.layout.panes.length);
  const sidebarOpen = useShell((s) => s.sidebarOpen);
  const note = place.view === "page" && place.path ? noteAt(notes, place.path) : undefined;
  // The journal's day: its page's actions once it has one.
  const day = place.view === "journal" ? noteAt(notes, place.path ?? journalPath(isoDay(new Date()))) : undefined;
  const board = place.view === "boards" && place.path ? place.path : null;
  // The buttons act on this pane: focus it first.
  const inPane = (run: () => void) => () => {
    useWorkspace.getState().focusPane(pane.id);
    run();
  };

  return (
    <header className="flex h-11 shrink-0 items-center gap-1 px-3">
      {!sidebarOpen && first && (
        <button type="button" aria-label="Show sidebar" title={keyTitle("Show sidebar", "sidebar")} onClick={useShell.getState().toggleSidebar} className={iconButton}>
          <Icon name="sidebar" />
        </button>
      )}
      <button type="button" aria-label="Back" title={keyTitle("Back", "back")} disabled={tab.back.length === 0} onClick={inPane(() => useWorkspace.getState().goBack())} className={iconButton}>
        <Icon name="back" />
      </button>
      <button type="button" aria-label="Forward" title={keyTitle("Forward", "forward")} disabled={tab.forward.length === 0} onClick={inPane(() => useWorkspace.getState().goForward())} className={iconButton}>
        <Icon name="forward" />
      </button>
      <div className="ml-1 flex min-w-0 flex-1 items-center gap-1 text-13">
        {note ? (
          <Breadcrumb note={note} notes={notes} />
        ) : board ? (
          <BoardCrumbs path={board} />
        ) : place.view === "tags" && place.path ? (
          <ViewCrumbs view="tags" current={place.path} />
        ) : place.view === "highlights" && place.path ? (
          <SourceCrumbs path={place.path} />
        ) : place.view === "journal" ? (
          <JournalCrumbs path={place.path} />
        ) : place.view === "page" && isDraft(place.path) ? (
          <span className="truncate font-medium">New page</span>
        ) : (
          <span className="truncate font-medium">{viewTitle(place.view)}</span>
        )}
      </div>
      {first && <AutonomousMark />}
      {place.view === "journal" && <JournalActions />}
      {(note ?? day) && <PageActions note={(note ?? day)!} paneId={pane.id} />}
      {board && <BoardActions path={board} />}
      {panes > 1 && (
        <button type="button" aria-label="Close pane" title="Close pane" onClick={() => useWorkspace.getState().closePane(pane.id)} className={iconButton}>
          <Icon name="close" />
        </button>
      )}
    </header>
  );
}

/** "Tag Database › #task": the first part leads back to the whole view. */
function ViewCrumbs({ view, current, icon }: { view: ViewId; current: string; icon?: string }) {
  return (
    <span className="flex min-w-0 items-center gap-1">
      <button type="button" className="rounded px-1 text-muted hover:bg-hover hover:text-ink" onClick={(e) => useWorkspace.getState().go({ view }, howFrom(e))}>
        {viewTitle(view)}
      </button>
      <span aria-hidden="true" className="text-muted">
        ›
      </span>
      {icon && <IconOrEmoji icon={icon} />}
      <span className="truncate font-medium">{current}</span>
    </span>
  );
}

/** "Highlights › A primer", for a PDF open in the reader. */
function SourceCrumbs({ path }: { path: string }) {
  return <ViewCrumbs view="highlights" current={useSourceTitle(path)} icon={lineIcon("book")} />;
}

function viewTitle(view: string): string {
  if (view === "home") return "Home";
  if (view === "tasks") return "Tasks";
  if (view === "overview") return "Project overview";
  if (view === "web") return "Browser";
  return findNav(view as never)?.label ?? "";
}

/** A parent in the breadcrumb: a plain click goes there, Ctrl, Shift, Alt
 * and the middle button open it as they do anywhere, right-click shows the
 * Open menu. */
function Crumb({ note, current }: { note: NoteMeta; current?: boolean }) {
  const openPath = useWorkspace((s) => s.openPath);
  const Tag = current ? "span" : "button";
  return (
    <Tag
      {...(current ? {} : { type: "button" as const, onClick: (e: MouseEvent) => openPath(note.path, howFrom(e)), ...openMenuHandlers(note.path) })}
      className={`flex min-w-0 items-center gap-1.5 rounded-md px-1.5 py-0.5 ${current ? "font-medium" : "text-muted hover:bg-hover hover:text-ink"}`}
    >
      <IconOrEmoji icon={iconOf(note)} />
      <span className="truncate">{titleOf(note)}</span>
    </Tag>
  );
}

/** Parents left out of a long breadcrumb, as a menu of them. */
function HiddenCrumbs({ notes }: { notes: NoteMeta[] }) {
  const { openPath } = useWorkspace.getState();
  return (
    <Menu
      label="Show the parents left out"
      align="left"
      float
      buttonClass="rounded-md px-1.5 py-0.5 text-muted hover:bg-hover hover:text-ink"
      items={notes.map((note) => ({ label: titleOf(note), icon: <IconOrEmoji icon={iconOf(note)} />, onSelect: () => openPath(note.path) }))}
    >
      …
    </Menu>
  );
}

function Breadcrumb({ note, notes }: { note: NoteMeta; notes: NoteMeta[] }) {
  const project = note.kind !== "project" && note.project ? projects(notes).find((p) => p.project === note.project) : undefined;
  const chain = [...(project ? [project] : []), ...ancestors(notes, note).filter((a) => a.path !== project?.path)];
  const shown = chain.length > 3 ? [chain[0]!, ...chain.slice(-2)] : chain;
  return (
    <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-0.5">
      {shown.map((crumb, i) => (
        <span key={crumb.path} className="flex min-w-0 items-center gap-0.5">
          {i === 1 && chain.length > 3 && <HiddenCrumbs notes={chain.slice(1, -2)} />}
          <Crumb note={crumb} />
          <span className="text-muted/70">/</span>
        </span>
      ))}
      <Crumb note={note} current />
    </nav>
  );
}

/** Saving is quick: only work that waits longer than this is said to be unsaved. */
const UNSAVED_MS = 1000;

/** No dot while saved. Unsaved work shows a still dot only once it has waited UNSAVED_MS; a failure shows a danger dot at once. */
function SaveDot({ state }: { state: keyof typeof STATUS }) {
  const late = useAfter(UNSAVED_MS);
  if (state === "failed") return <span className="size-1.5 rounded-full bg-danger" aria-hidden="true" />;
  if (state === "saved" || !late) return null;
  return <span className="size-1.5 rounded-full bg-warning" aria-hidden="true" />;
}

function PageActions({ note, paneId }: { note: NoteMeta; paneId: string }) {
  const saveState = useShell((s) => s.saveStates[note.path] ?? "saved");
  const panelOpen = useShell((s) => s.panels.includes(paneId));
  const sourceOpen = useShell((s) => s.sourceOpen);
  const favourite = usePrefs((s) => s.favourites.includes(note.path));
  const toggleFavourite = usePrefs((s) => s.toggleFavourite);
  const shell = useShell.getState();
  const [choosing, setChoosing] = useState(false);
  const smart = useSmartLayout(note.path);
  const smartPage = useSmartPage(note.path);
  // A page has one mind map: the menu opens it once it exists.
  const hasMap = useBoards((s) => s.list.some((b) => b.source !== undefined && (b.source === mapKey(note) || b.source === note.path)));
  const actions = useRef<HTMLDivElement>(null);
  useAskedPageOpens(note.path, actions, useCallback(() => setChoosing(true), []));

  return (
    <div ref={actions} className="flex shrink-0 items-center gap-0.5">
      <span role="status" title={STATUS[saveState]} className={`mr-1.5 flex items-center gap-1.5 rounded px-2 py-0.5 text-12 ${saveState === "failed" ? "bg-danger/10 text-danger" : "text-muted"}`}>
        <SaveDot key={saveState} state={saveState} />
        <span className="kasten-topbar-word">{STATUS[saveState]}</span>
      </span>
      {movable(note) && !note.project && !note.parent && (
        <Button tone="quiet" size="sm" icon="move-to" onClick={() => shell.setMoving(note.path)} title="Put this page in a project" className="mr-1">
          <span className="kasten-topbar-word">Add to project</span>
        </Button>
      )}
      <button
        type="button"
        aria-label={favourite ? "Remove from Favourites" : "Add to Favourites"}
        title={favourite ? "Remove from Favourites" : "Add to Favourites"}
        aria-pressed={favourite}
        onClick={() => toggleFavourite(note.path)}
        className={`${iconButton} ${favourite ? "text-favourite" : ""}`}
      >
        <Icon name="star" className={favourite ? "fill-current" : ""} />
      </button>
      {note.kind === "project" && <ProjectJournalButton project={note} />}
      <AskAiButton note={note} />
      <IconButton icon="panel" label="Outline and details" title={keyTitle("Outline and details", "panel")} active={panelOpen} onClick={() => shell.togglePanel(paneId)} />
      <Menu
        label="Page options"
        buttonClass={iconButton}
        items={pageMenuEntries({ note, smart, smartPage, hasMap, sourceOpen, chooseOpens: () => setChoosing(true) })}
      >
        <Icon name="more" />
      </Menu>
      {choosing && <PageOpensMenu path={note.path} anchor={actions} onClose={() => setChoosing(false)} />}
    </div>
  );
}
