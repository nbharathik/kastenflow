// What a page, a whiteboard and the journal put in their pane's row. The
// quiet ones (the star, the journal, the AI panel) show under the pointer and
// are always in "more" as well.

import { useCallback, useState, type ReactNode, type RefObject } from "react";

import { useLocalVoices } from "../features/aloud/local-voices";
import { lazyNow } from "../lib/lazy-now";
import { mapKey } from "../features/boards/map-key";
import { boardTitle, useBoards } from "../features/boards/store";
import { closeAiPanel, openAiPanel, panelKey, usePanels } from "../features/chat/panels/state";
import { useHiddenFromAi } from "../features/hidden-from-ai/store";
import { hiddenItem } from "../features/hidden-from-ai/switch";
import { dayOfPath } from "../features/journal/feed";
import { pickDay } from "../features/journal/pick-day";
import { usePageLanguage, useSmartLayout, useSmartPage } from "../features/pages/present/actions";
import { keyHint } from "../features/shortcuts/store";
import { toggleSlides, useSlidesShown, useTalk } from "../features/talk/state";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import { saveNow } from "../features/workspace/page/save-notice";
import { movable } from "../features/workspace/tree";
import { addDays } from "../lib/dates";
import { later } from "../lib/later";
import { useShell } from "../lib/store";
import { useToday } from "../lib/use-today";
import type { NoteMeta } from "../lib/vault/types";
import { Icon } from "../ui/Icon";
import type { PaneAction } from "../ui/PaneBar";
import { useAfter } from "../ui/Wait";
import type { MenuEntry } from "./menu-types";
import { PageOpensMenu, useAskedPageOpens } from "./PageOpens";

/** The page menu's rows and all they can do; fetched as soon as a page is shown. */
const pageMenu = later(() => import("./page-menu"));
/** In the menu, should it be opened before that. */
const COMING: MenuEntry[] = [{ id: "coming", custom: <p className="px-2 py-1.5 text-13 text-muted">Opening…</p> }];

/** Loaded when they are first asked for, not with the window. */
const MapChip = lazyNow(() => import("../features/boards/MapChip").then((m) => m.MapChip));
const ProjectJournalPeek = lazyNow(() => import("../features/journal/project/ProjectJournalPeek").then((m) => m.ProjectJournalPeek));

export interface BarParts {
  middle?: ReactNode;
  aside?: ReactNode;
  actions?: PaneAction[];
  more?: MenuEntry[];
  moreLabel?: string;
  panel?: { open: boolean; onToggle: () => void; keys?: string; quiet?: boolean };
  /** What one of them opened, drawn beside the row. */
  opened?: ReactNode;
}

const NONE: BarParts = {};

/** The star, the same for whatever can be starred. */
function star(path: string, on: boolean): PaneAction {
  const label = on ? "Remove from Favourites" : "Add to Favourites";
  return { id: "star", label, icon: "star", iconClass: `size-[17px] ${on ? "fill-current text-favourite" : ""}`, active: on, quiet: true, keys: path.endsWith(".md") ? keyHint("favourite-page") : undefined, onSelect: () => usePrefs.getState().toggleFavourite(path) };
}

/** Saving is quick: only work that waits longer than this is said to be unsaved. */
const UNSAVED_MS = 1000;

/** Nothing while a page is saved. What waits shows after a moment, what failed at once. */
function PageSaved({ path }: { path: string }) {
  const state = useShell((s) => s.saveStates[path] ?? "saved");
  return state === "saved" ? null : <Unsaved key={state} failed={state === "failed"} />;
}

function Unsaved({ failed }: { failed: boolean }) {
  const late = useAfter(UNSAVED_MS);
  if (!failed && !late) return null;
  if (!failed) return <span className="mr-1 rounded-sm px-1.5 py-0.5 text-12 text-muted">Saving…</span>;
  return (
    <button type="button" title="Try to save it again" aria-label="Not saved: try again" className="mr-1 rounded-sm bg-danger/10 px-1.5 py-0.5 text-12 text-danger hover:bg-danger/20" onClick={() => void saveNow()}>
      Not saved
    </button>
  );
}

/** A page's own parts, or none without a page. */
export function usePageParts(note: NoteMeta | undefined, paneId: string, bar: RefObject<HTMLElement | null>): BarParts {
  const path = note?.path ?? "";
  const key = note ? panelKey(note) : "";
  const panelOpen = useShell((s) => s.panels.includes(paneId));
  const sourceOpen = useShell((s) => s.sourceOpen);
  const favourite = usePrefs((s) => s.favourites.includes(path));
  const aiOpen = usePanels((s) => s.list.some((p) => p.key === key));
  const client = useWorkspace((s) => s.client);
  const smart = useSmartLayout(path);
  const smartPage = useSmartPage(path);
  const language = usePageLanguage(path);
  const talk = useTalk(path);
  const slidesShown = useSlidesShown(paneId);
  // A page has one mind map: the menu opens it once it exists.
  const hasMap = useBoards((s) => note !== undefined && s.list.some((b) => b.source !== undefined && (b.source === mapKey(note) || b.source === path)));
  /** What is open: the list of where the page opens, or the project's journal, for the page it was asked for. */
  const [open, setOpen] = useState<{ what: "opens" | "journal"; path: string } | null>(null);
  const choose = useCallback(() => setOpen({ what: "opens", path }), [path]);
  const close = useCallback(() => setOpen(null), []);
  // The menu's row says how it stands.
  useHiddenFromAi(path);
  useAskedPageOpens(path, bar, choose);
  // The menu offers Read aloud from the moment a voice is found.
  useLocalVoices((s) => s.any);
  const menu = pageMenu.useCode(note !== undefined);
  if (!note) return NONE;

  const shell = useShell.getState();
  const opened = open?.path === path ? open.what : null;
  const project = note.kind === "project" && note.project ? note : null;
  const actions: PaneAction[] = [
    // A talk: the page alone, or the page and its slides.
    ...(talk ? [{ id: "talk-slides", label: "Page and slides", icon: "present", active: slidesShown, onSelect: () => toggleSlides(paneId) } as const] : []),
    ...(movable(note) && !note.project && !note.parent ? [{ id: "add-to-project", label: "Add to project", icon: "move-to", quiet: true, onSelect: () => shell.setMoving(path) } as const] : []),
    star(path, favourite),
    ...(project ? [{ id: "journal", label: "Project journal", icon: "journal", quiet: true, active: opened === "journal", onSelect: () => (opened === "journal" ? close() : setOpen({ what: "journal", path })) } as const] : []),
    { id: "ai", label: "AI panel", icon: "sparkle", quiet: true, active: aiOpen, keys: keyHint("ai-panel"), onSelect: () => (aiOpen ? closeAiPanel(key) : void openAiPanel(note)) },
  ];
  return {
    aside: <PageSaved path={path} />,
    actions,
    panel: { open: panelOpen, onToggle: () => shell.togglePanel(paneId), keys: keyHint("panel") },
    more: menu?.pageMenuEntries({ note, smart, smartPage, talk, language, hasMap, sourceOpen }) ?? COMING,
    moreLabel: "Page options",
    opened: (
      <>
        {opened === "opens" && <PageOpensMenu path={path} anchor={bar} onClose={close} />}
        {opened === "journal" && project && client && (
          <ProjectJournalPeek client={client} project={project} onClose={close} />
        )}
      </>
    ),
  };
}

/** A whiteboard's: its star and menu, its right panel where it stands in a pane, and on a page's map what brings it in step with the page. */
export function useBoardParts(path: string | null, paneId: string | null): BarParts {
  const favourite = usePrefs((s) => path !== null && s.favourites.includes(path));
  const title = useBoards((s) => (path === null ? "" : boardTitle(s.list, path)));
  useHiddenFromAi(path);
  const panelOpen = useShell((s) => paneId !== null && s.panels.includes(paneId));
  if (path === null) return NONE;
  const { go, openPath, trash } = useWorkspace.getState();
  return {
    aside: (
      <MapChip path={path} />
    ),
    actions: [star(path, favourite)],
    ...(paneId === null ? {} : { panel: { open: panelOpen, onToggle: () => useShell.getState().togglePanel(paneId), keys: keyHint("panel") } }),
    more: [
      { label: "Open in new tab", icon: <Icon name="external" className="size-4" />, onSelect: () => openPath(path, "tab") },
      { label: "All whiteboards", command: "boards", icon: <Icon name="board" className="size-4" />, onSelect: () => go({ view: "boards" }) },
      hiddenItem(path, title),
      "divider",
      { label: "Move to Trash", icon: <Icon name="trash" className="size-4" />, danger: true, onSelect: () => void trash(path) },
    ],
    moreLabel: "Board actions",
  };
}

/** The journal's: a day back or forward, today, and the calendar. The view adds its list of days (JournalView). */
export function useJournalParts(path: string | undefined, shown: boolean): BarParts {
  const today = useToday();
  if (!shown) return NONE;
  const day = dayOfPath(path, today);
  return {
    actions: [
      { id: "prev-day", label: "Previous day", icon: "chevron-left", keys: keyHint("prev-day"), onSelect: () => pickDay(addDays(day, -1)) },
      { id: "next-day", label: "Next day", icon: "chevron", keys: keyHint("next-day"), onSelect: () => pickDay(addDays(day, 1)) },
      { id: "today", label: "Today", icon: "calendar-check", quiet: true, disabled: day === today, onSelect: () => pickDay(today) },
      { id: "calendar", label: "Calendar", icon: "calendar", quiet: true, keys: keyHint("calendar"), onSelect: () => useWorkspace.getState().go({ view: "calendar" }) },
    ],
  };
}
