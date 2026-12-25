// How this window shows things: theme, page font and width, where pages
// open. Preferences, not content, so they live in the browser's storage.
// Favourites, pins and the like are among them too, but belong to the open
// vault: each vault keeps its own (`vault-window.ts`).

import { create } from "zustand";

import { applyMotion, MOTION_PREFS, type MotionPref } from "../../lib/motion";
import { clampKeep, KEEP_DEFAULT } from "../../shell/keep-alive";
import { aloudRate } from "../aloud/state";
import { applyAgentTint } from "./agent-tint";
import { applyEasyRead, EASY_READ, readEasyRead, type EasyRead } from "./easy-read";
import { isProjectPlace, type ProjectPlace } from "../projects/panel/where";
import { isOpens, type Opens } from "./opens";
import { upToDate } from "./prefs-version";
import { names, readSaved } from "./saved";
import { ACCENTS, applyAccent, applyTheme, loadTheme, type Accent, type ThemePref } from "./theme";
import { keep, listsIn, NO_LISTS, sharedLists, type VaultLists } from "./vault-window";

export type PageFont = "default" | "serif" | "mono";

/** How wide page text runs: the usual column, a wider one (60rem), or the whole pane. */
export type PageWidth = "normal" | "wide" | "full";
export const PAGE_WIDTHS: readonly PageWidth[] = ["normal", "wide", "full"];

/** The size of page text: 13, 15, 17 or 19 pixels. */
export type TextSize = "small" | "normal" | "large" | "xl";
export const TEXT_SIZES: readonly TextSize[] = ["small", "normal", "large", "xl"];

/** How close together rows and blocks stand. */
export type Density = "comfortable" | "compact";
export const DENSITIES: readonly Density[] = ["comfortable", "compact"];

interface Stored extends VaultLists, EasyRead {
  font: PageFont;
  /** The size of page text, for every page that does not set its own. */
  textSize: TextSize;
  /** The width of page text, for every page that does not set its own. */
  pageWidth: PageWidth;
  spellcheck: boolean;
  /** The accent colour of buttons, selection and focus. */
  accent: Accent;
  /** The journal shows its list of days beside the page. */
  journalDays: boolean;
  /** Where a page picked in a calendar, table or board opens (Notion's peeks). */
  peekMode: PeekMode;
  /** A click on a page opens it in its own tab, keeping the one you are on. */
  newTabs: boolean;
  /** Home's sections in order, as Customize left them; null for the usual. */
  homeSections: string[] | null;
  /** Home's recent list: the kind of thing it shows ("all", "page", "board"...), and how it is laid out. */
  homeFilter: string;
  homeLayout: HomeLayout;
  /** What the Calendar shows on its days. */
  calendarShow: CalendarShow;
  /** The day weeks start on: 1 Monday, 0 Sunday, 6 Saturday. */
  weekStart: WeekStart;
  /** The sidebar's width in pixels, as its edge was dragged. */
  sidebarWidth: number;
  /** Whether menus, dialogs and views move as they open. */
  motion: MotionPref;
  /** Sidebar sections folded away, by title. */
  foldedSections: string[];
  /** Where a plain click on a link or sub-page opens, unless the page says otherwise. */
  pageLinksOpen: Opens;
  /** Where a plain click in the sidebar opens a page; null for as links do. */
  sidebarOpens: Opens | null;
  /** A small button to open beside shows on pages and links under the pointer. */
  openButton: boolean;
  /** Where "Project overview" opens it: the page's panel, a side peek, the project's page or full size. */
  projectOverview: ProjectPlace;
  /** "Open to the right" puts the page in the tab already there (true) or adds a tab beside it. */
  rightReplaces: boolean;
  /** The "+" on the tab strip makes new tabs in the pane to the right. */
  plusOpensRight: boolean;
  /** Quick notes and captures show under their project in the sidebar. */
  sidebarShowCards: boolean;
  /** The views pinned to the sidebar, in order, by their ids; null for the usual ones. */
  navPinned: string[] | null;
  /** The sidebar's list of all the views stood open; kept for an earlier version, which shows it. */
  moreViews: boolean;
  /** The sidebar's sections in the person's order, by title; null for the usual (shell/sidebar/sections.ts). */
  sidebarSections: string[] | null;
  /** The sidebar's sections that are turned off, by title; null for the usual. */
  sidebarOff: string[] | null;
  /** Whether a page's properties show under its title: always, folded, or folded when there are more than three. */
  propsFold: PropsFold;
  /** Pages whose properties were folded (true) or unfolded (false) by hand, by note id. */
  propsFolded: Record<string, boolean>;
  /** How many other recent tabs of a pane stay ready (hidden, with their state): 0 to 8, 0 is off. */
  keepTabs: number;
  /** The rows a table view shows open with their sub-items, by view (`tag|view`), as row ids. */
  subItemsOpen: Record<string, string[]>;
  /** Pages tint what an agent wrote today, with Keep and Undo on hover. Off unless turned on in the page menu. */
  agentTint: boolean;
  /** An earlier version of a page shows what it changed. */
  historyChanges: boolean;
  /** An open page scrolls to what an agent changes in it. Off unless turned on in the bar that tells of a change. */
  followEdits: boolean;
  /** Single letters act in lists (J, K, X, C, S…), and G and a letter go to a view. Off for people whose assistive tools send letters of their own. */
  singleKeys: boolean;
  /** One line names the key of something done with the mouse again and again. */
  keyTips: boolean;
  /** The bar at the foot of the window. Off, how things stand is at the foot of the sidebar. */
  statusBar: boolean;
  /** The row of tabs is left out while there is one tab in one pane. */
  hideOneTab: boolean;
  /** The sidebar is out of sight while a deck fills the window. */
  hideSidebarInDecks: boolean;
  /** The slides of a talk show beside its page, and how wide they are there. */
  talkSlides: boolean;
  talkWidth: number;
  /** How close together the sidebar's rows stand, and those of lists, tables and pages. */
  sidebarDensity: Density;
  contentDensity: Density;
  /** What was last chosen in the export window, read by `export/window/choices.ts`; null before the first export. */
  exportChoices: Readonly<Record<string, unknown>> | null;
  /** Ctrl+K shows the start of the chosen page beside its list, where there is room. */
  palettePreview: boolean;
  /** Under a page, up to three pages that share its telling words and are not linked yet (features/come-back). */
  comeBack: boolean;
  /** How fast a page is read aloud, 1 being the voice's own speed. */
  aloudRate: number;
}

export type PropsFold = "shown" | "folded" | "auto";
export const PROPS_FOLDS: readonly PropsFold[] = ["shown", "folded", "auto"];

const foldChoices = (value: unknown): Record<string, boolean> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter((e): e is [string, boolean] => typeof e[1] === "boolean"))
    : {};

const openRows = (value: unknown): Record<string, string[]> =>
  value && typeof value === "object" && !Array.isArray(value)
    ? Object.fromEntries(Object.entries(value).filter((e): e is [string, string[]] => Array.isArray(e[1])).map(([k, v]) => [k, v.filter((id): id is string => typeof id === "string")]))
    : {};

/** The sidebar's usual width and its limits. */
export const SIDEBAR_WIDTH = { initial: 240, min: 200, max: 440 };

const sidebarWidth = (value: unknown): number =>
  typeof value === "number" && value >= SIDEBAR_WIDTH.min && value <= SIDEBAR_WIDTH.max ? Math.round(value) : SIDEBAR_WIDTH.initial;

/** The usual width of the slides beside a talk, and its limits. */
export const TALK_WIDTH = { initial: 420, min: 280, max: 720 };

const talkWidth = (value: unknown): number =>
  typeof value === "number" && value >= TALK_WIDTH.min && value <= TALK_WIDTH.max ? Math.round(value) : TALK_WIDTH.initial;

/** What the Calendar shows: journal days, notes by their date properties,
 * dated to-dos, notes that mention a day, and notes made on a day. */
/** The day weeks start on: 1 Monday, 0 Sunday, 6 Saturday. */
export type WeekStart = 0 | 1 | 6;
export const WEEK_STARTS: readonly WeekStart[] = [1, 0, 6];

export interface CalendarShow {
  journal: boolean;
  dated: boolean;
  tasks: boolean;
  mentions: boolean;
  made: boolean;
}

export const CALENDAR_SHOW: CalendarShow = { journal: true, dated: true, tasks: true, mentions: true, made: false };

function readShow(value: unknown): CalendarShow {
  const saved = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof CalendarShow, unknown>>;
  const pick = (key: keyof CalendarShow) => (typeof saved[key] === "boolean" ? (saved[key] as boolean) : CALENDAR_SHOW[key]);
  return { journal: pick("journal"), dated: pick("dated"), tasks: pick("tasks"), mentions: pick("mentions"), made: pick("made") };
}

export type PeekMode = "center" | "side" | "full";
const PEEKS: readonly PeekMode[] = ["center", "side", "full"];

/** Home's recent list as rows, or as a denser grid of two columns. */
export type HomeLayout = "list" | "grid";

interface PrefsState extends Stored {
  theme: ThemePref;
  setTheme(theme: ThemePref): void;
  set(patch: Partial<Stored>): void;
  toggleFavourite(path: string): void;
  /** Keeps favourites and pinned pages pointing at a note that moved or went away. */
  moveFavourite(from: string, to: string | null): void;
  /** Pins a page to the top of its project in the sidebar, or unpins it. */
  togglePinnedPage(path: string): void;
  /** Pins a project folder to the top of the list, or unpins it. */
  togglePinnedProject(project: string): void;
}

const KEY = "kasten.prefs";
/** What a window starts with. Changing one of these reaches people who already use the app only with a move in `prefs-version.ts`. */
const DEFAULTS: Stored = {
  ...NO_LISTS,
  ...EASY_READ,
  font: "default",
  textSize: "normal",
  pageWidth: "normal",
  spellcheck: true,
  accent: "blue",
  journalDays: true,
  peekMode: "full",
  newTabs: false,
  homeSections: null,
  homeFilter: "all",
  homeLayout: "list",
  calendarShow: CALENDAR_SHOW,
  weekStart: 1,
  sidebarWidth: SIDEBAR_WIDTH.initial,
  motion: "system",
  foldedSections: [],
  pageLinksOpen: "here",
  sidebarOpens: null,
  openButton: true,
  projectOverview: "panel",
  rightReplaces: false,
  plusOpensRight: false,
  sidebarShowCards: false,
  navPinned: null,
  moreViews: false,
  sidebarSections: null,
  sidebarOff: null,
  propsFold: "folded",
  propsFolded: {},
  keepTabs: KEEP_DEFAULT,
  subItemsOpen: {},
  agentTint: false,
  historyChanges: true,
  followEdits: false,
  singleKeys: true,
  keyTips: true,
  statusBar: false,
  hideOneTab: false,
  hideSidebarInDecks: true,
  talkSlides: true,
  talkWidth: TALK_WIDTH.initial,
  sidebarDensity: "comfortable",
  contentDensity: "comfortable",
  exportChoices: null,
  palettePreview: true,
  comeBack: true,
  aloudRate: 1,
};

/** Puts the densities on the page, where the row heights follow them (styles.css). */
function applyDensity({ sidebarDensity, contentDensity }: Pick<Stored, "sidebarDensity" | "contentDensity">): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement.dataset;
  root.sidebar = sidebarDensity;
  root.density = contentDensity;
}

function load(): Stored {
  try {
    const saved = upToDate(KEY) as Partial<Stored> & { smallText?: unknown; fullWidth?: unknown };
    const accent = ACCENTS.includes(saved.accent as Accent) ? (saved.accent as Accent) : "blue";
    // Before there were four sizes there was one switch, "Small text".
    const textSize = TEXT_SIZES.includes(saved.textSize as TextSize) ? (saved.textSize as TextSize) : saved.smallText === true ? "small" : "normal";
    delete saved.smallText;
    // Before there were three widths there was one switch, "Full width".
    const pageWidth = PAGE_WIDTHS.includes(saved.pageWidth as PageWidth) ? (saved.pageWidth as PageWidth) : saved.fullWidth === true ? "full" : "normal";
    delete saved.fullWidth;
    return {
      ...DEFAULTS,
      ...saved,
      // The open vault brings its own.
      ...NO_LISTS,
      ...readEasyRead(saved),
      accent,
      textSize,
      pageWidth,
      journalDays: saved.journalDays !== false,
      peekMode: PEEKS.includes(saved.peekMode as PeekMode) ? (saved.peekMode as PeekMode) : "full",
      newTabs: saved.newTabs === true,
      homeSections: Array.isArray(saved.homeSections) ? names(saved.homeSections) : null,
      homeFilter: typeof saved.homeFilter === "string" ? saved.homeFilter : "all",
      homeLayout: saved.homeLayout === "grid" ? "grid" : "list",
      calendarShow: readShow(saved.calendarShow),
      weekStart: WEEK_STARTS.includes(saved.weekStart as WeekStart) ? (saved.weekStart as WeekStart) : 1,
      sidebarWidth: sidebarWidth(saved.sidebarWidth),
      motion: MOTION_PREFS.includes(saved.motion as MotionPref) ? (saved.motion as MotionPref) : "system",
      foldedSections: names(saved.foldedSections),
      pageLinksOpen: isOpens(saved.pageLinksOpen) ? saved.pageLinksOpen : "here",
      sidebarOpens: isOpens(saved.sidebarOpens) ? saved.sidebarOpens : null,
      openButton: saved.openButton !== false,
      projectOverview: isProjectPlace(saved.projectOverview) ? saved.projectOverview : "panel",
      rightReplaces: saved.rightReplaces === true,
      plusOpensRight: saved.plusOpensRight === true,
      sidebarShowCards: saved.sidebarShowCards === true,
      navPinned: Array.isArray(saved.navPinned) ? names(saved.navPinned) : null,
      moreViews: saved.moreViews === true,
      sidebarSections: Array.isArray(saved.sidebarSections) ? names(saved.sidebarSections) : null,
      sidebarOff: Array.isArray(saved.sidebarOff) ? names(saved.sidebarOff) : null,
      keepTabs: clampKeep(saved.keepTabs),
      propsFold: PROPS_FOLDS.includes(saved.propsFold as PropsFold) ? (saved.propsFold as PropsFold) : DEFAULTS.propsFold,
      propsFolded: foldChoices(saved.propsFolded),
      subItemsOpen: openRows(saved.subItemsOpen),
      agentTint: saved.agentTint === true,
      historyChanges: saved.historyChanges !== false,
      followEdits: saved.followEdits === true,
      singleKeys: saved.singleKeys !== false,
      keyTips: saved.keyTips !== false,
      statusBar: saved.statusBar === true,
      hideOneTab: saved.hideOneTab === true,
      hideSidebarInDecks: saved.hideSidebarInDecks !== false,
      talkSlides: saved.talkSlides !== false,
      talkWidth: talkWidth(saved.talkWidth),
      sidebarDensity: saved.sidebarDensity === "compact" ? "compact" : "comfortable",
      contentDensity: saved.contentDensity === "compact" ? "compact" : "comfortable",
      exportChoices: saved.exportChoices && typeof saved.exportChoices === "object" ? saved.exportChoices : null,
      palettePreview: saved.palettePreview !== false,
      comeBack: saved.comeBack !== false,
      aloudRate: aloudRate(saved.aloudRate),
    };
  } catch {
    return DEFAULTS;
  }
}

/** The settings of `state`, without its actions and what belongs to a vault. */
const settingsOf = (state: Stored): Partial<Stored> =>
  Object.fromEntries((Object.keys(DEFAULTS) as (keyof Stored)[]).filter((key) => !(key in NO_LISTS)).map((key) => [key, state[key]]));

/** Keeps what `patch` changed. The rest stays as it was last kept: another window can have changed it since this one read it. */
function save(state: Stored, patch: Partial<Stored>): void {
  try {
    const kept = readSaved(KEY) ?? {};
    const settings = settingsOf(state);
    const lasting = Object.entries(kept).filter(([key]) => key in settings && !(key in patch));
    localStorage.setItem(KEY, JSON.stringify({ ...sharedLists(), ...settings, ...Object.fromEntries(lasting) }));
  } catch {
    // Preferences fall back to their defaults next time.
  }
}

export const usePrefs = create<PrefsState>()((set, get) => {
  const update = (patch: Partial<Stored>) => {
    set(patch);
    if (patch.accent) applyAccent(patch.accent);
    if (patch.motion) applyMotion(patch.motion);
    if (patch.keepTabs !== undefined) set({ keepTabs: clampKeep(patch.keepTabs) });
    if (patch.agentTint !== undefined) applyAgentTint(patch.agentTint);
    if (patch.sidebarDensity || patch.contentDensity) applyDensity(get());
    if (Object.keys(patch).some((key) => key in EASY_READ)) applyEasyRead(get());
    const lists = listsIn(patch);
    if (Object.keys(lists).length > 0) keep(lists);
    save(get(), patch);
  };
  const stored = load();
  applyAgentTint(stored.agentTint);
  applyDensity(stored);
  applyEasyRead(stored);
  return {
    ...stored,
    theme: loadTheme(),
    setTheme(theme) {
      applyTheme(theme);
      set({ theme });
    },
    set: update,
    toggleFavourite(path) {
      const { favourites } = get();
      update({ favourites: favourites.includes(path) ? favourites.filter((p) => p !== path) : [...favourites, path] });
    },
    moveFavourite(from, to) {
      const { favourites, pinnedPages } = get();
      const follow = (list: string[]) => (to ? list.map((p) => (p === from ? to : p)) : list.filter((p) => p !== from));
      // Pinned pages follow a page the way favourites do.
      const patch: Partial<Stored> = {};
      if (favourites.includes(from)) patch.favourites = follow(favourites);
      if (pinnedPages.includes(from)) patch.pinnedPages = follow(pinnedPages);
      if (patch.favourites || patch.pinnedPages) update(patch);
    },
    togglePinnedPage(path) {
      const { pinnedPages } = get();
      update({ pinnedPages: pinnedPages.includes(path) ? pinnedPages.filter((p) => p !== path) : [...pinnedPages, path] });
    },
    togglePinnedProject(project) {
      const { pinnedProjects } = get();
      update({ pinnedProjects: pinnedProjects.includes(project) ? pinnedProjects.filter((p) => p !== project) : [...pinnedProjects, project] });
    },
  };
});
