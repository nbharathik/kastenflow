// Views load when first opened (what the window starts with is asked for at
// its very start, by main.tsx), and in idle time once the vault is open, one
// at a time, so the window starts with less code to parse, stays quick while
// the rest loads, and opening a view later is still instant.

import { useDecks } from "../features/slides/store";
import type { Place } from "../features/workspace/tabs";
import { LazyBoard } from "../features/boards/canvas/LazyBoard";
import { LazyDeck } from "../features/slides/LazyDeck";
import { fetchPutOff } from "../lib/later";
import { lazyNow, type LazyNow } from "../lib/lazy-now";
import { usedViews } from "./used-views";

import { loadSettings } from "../features/workspace/views/settings/SettingsWindow";

const home = () => import("../features/home/Home");
const inbox = () => import("../features/inbox/Inbox");
const journal = () => import("../features/journal/JournalView");
const calendar = () => import("../features/calendar/CalendarView");
const chat = () => import("../features/chat/ChatView");
const library = () => import("../features/library/LibraryView");
const search = () => import("../features/search/SearchView");
const review = () => import("../features/review/Review");
const history = () => import("../features/review/History");
const tagsHome = () => import("../features/tags/TagsHome");
const tagDatabase = () => import("../features/tags/TagDatabase");
const boardsHome = () => import("../features/boards/BoardsHome");
const slidesHome = () => import("../features/slides/SlidesHome");
const tasks = () => import("../features/tasks/TasksView");
const trash = () => import("../features/workspace/views/Trash");
const reader = () => import("../features/sources/reader/PdfReader");
const highlights = () => import("../features/sources/HighlightsHome");
const importView = () => import("../features/import/ImportView");
const graph = () => import("../features/graph/GraphView");
const projectOverview = () => import("../features/projects/overview/ProjectOverview");
const projectsHub = () => import("../features/projects/hub/ProjectsHub");
const browser = () => import("../features/browser/BrowserView");
const collections = () => import("../features/collections/CollectionsView");
const references = () => import("../features/references/ReferencesView");
const reviewScreens = () => import("../features/review-screens/ReviewScreens");
const skills = () => import("../features/skills/SkillsView");
const published = () => import("../features/publish/PublishedView");
const automations = () => import("../features/automations/AutomationsView");
const agents = () => import("../features/agents/view/AgentsView");
/** A project page's home; the page loads it itself, this only fetches it early. */
const projectHome = () => import("../features/projects/ProjectHome");

export const Home = lazyNow(() => home().then((m) => m.Home));
export const Inbox = lazyNow(() => inbox().then((m) => m.Inbox));
export const JournalView = lazyNow(() => journal().then((m) => m.JournalView));
export const CalendarView = lazyNow(() => calendar().then((m) => m.CalendarView));
export const ChatView = lazyNow(() => chat().then((m) => m.ChatView));
export const LibraryView = lazyNow(() => library().then((m) => m.LibraryView));
/** Search everything: what fits, page by page, with the sentences found. */
export const SearchView = lazyNow(() => search().then((m) => m.SearchView));
export const Review = lazyNow(() => review().then((m) => m.Review));
export const History = lazyNow(() => history().then((m) => m.History));
export const TagsHome = lazyNow(() => tagsHome().then((m) => m.TagsHome));
export const TagDatabase = lazyNow(() => tagDatabase().then((m) => m.TagDatabase));
export const BoardsHome = lazyNow(() => boardsHome().then((m) => m.BoardsHome));
export const SlidesHome = lazyNow(() => slidesHome().then((m) => m.SlidesHome));
export const Tasks = lazyNow(() => tasks().then((m) => m.Tasks));
export const Trash = lazyNow(() => trash().then((m) => m.Trash));
/** The PDF reader brings pdf.js, whose own code loads with the first PDF. */
export const PdfReader = lazyNow(() => reader().then((m) => m.default));
export const HighlightsHome = lazyNow(() => highlights().then((m) => m.HighlightsHome));
export const ImportView = lazyNow(() => importView().then((m) => m.ImportView));
export const GraphView = lazyNow(() => graph().then((m) => m.GraphView));
/** The full-screen project overview, with its tabs and saved tables. */
export const ProjectOverview = lazyNow(() => projectOverview().then((m) => m.ProjectOverview));
/** The Projects hub: every project as a card, with its status and figures. */
export const ProjectsHub = lazyNow(() => projectsHub().then((m) => m.ProjectsHub));
/** The browser tab: a native web view over a placeholder, with its bar and capture. */
export const BrowserView = lazyNow(() => browser().then((m) => m.BrowserView));
/** Saved searches: a list of collections and the open one's results. */
export const CollectionsView = lazyNow(() => collections().then((m) => m.CollectionsView));
/** The bibliography: every reference in a table, with its edit, its citations and its rename. */
export const ReferencesView = lazyNow(() => references().then((m) => m.ReferencesView));
/** The daily and weekly review: what waits, read from the vault, changing nothing by being open. */
export const ReviewScreens = lazyNow(() => reviewScreens().then((m) => m.ReviewScreens));
/** What is on the web, with its links, what changed since and the way to take it back. */
export const PublishedView = lazyNow(() => published().then((m) => m.PublishedView));
/** What happens by itself: the automations, their results and their history. */
export const AutomationsView = lazyNow(() => automations().then((m) => m.AutomationsView));
/** Who is at work in the vault, what each does and did, and the way to hold one back. */
export const AgentsView = lazyNow(() => agents().then((m) => m.default));

/** What the AI knows: the skills, styles and memory it follows. */
export const SkillsView = lazyNow(() => skills().then((m) => m.SkillsView));

type Code = Pick<LazyNow<never>, "load" | "ready">;

/** The code a view is drawn with, by the view's name; for those that open a file, `file` is what the file is drawn with. */
const CODE: Partial<Record<string, { home: Code; file?: Code }>> = {
  home: { home: Home },
  inbox: { home: Inbox },
  journal: { home: JournalView },
  calendar: { home: CalendarView },
  chat: { home: ChatView },
  library: { home: LibraryView },
  review: { home: Review },
  history: { home: History },
  tags: { home: TagsHome, file: TagDatabase },
  boards: { home: BoardsHome, file: LazyBoard },
  slides: { home: SlidesHome, file: LazyDeck },
  tasks: { home: Tasks },
  trash: { home: Trash },
  highlights: { home: HighlightsHome, file: PdfReader },
  import: { home: ImportView },
  graph: { home: GraphView },
  overview: { home: ProjectOverview },
  projects: { home: ProjectsHub },
  web: { home: BrowserView },
  collections: { home: CollectionsView },
  references: { home: ReferencesView },
  reviews: { home: ReviewScreens },
  published: { home: PublishedView },
  automations: { home: AutomationsView },
  agents: { home: AgentsView },
  skills: { home: SkillsView },
  search: { home: SearchView },
};

/** The code `place` is drawn with; null for what is there from the start, a page (which has its own way) and a plugin's view. */
export function codeOf({ view, path }: Pick<Place, "view" | "path">): Code | null {
  const code = CODE[view];
  return (path ? code?.file : undefined) ?? code?.home ?? null;
}

/** A vault with decks gets the Slides view, the deck editor and its engine; one without never pays for them. */
async function slides(): Promise<void> {
  if (useDecks.getState().list.length === 0) return;
  await Promise.all([SlidesHome.load(), LazyDeck.load()]);
  await (await import("@kasten-slides/wasm")).loadSlides();
}

/** The views that are fetched ahead, in the usual order: most used first. */
const AHEAD = ["home", "inbox", "journal", "library", "search", "tasks", "calendar", "boards", "tags", "chat", "highlights", "review", "history", "trash"];

/** The tabs of each project and where was written last are remembered once the window is at rest. */
const leftTabs = () => import("../features/projects/hub/page/remember").then((m) => m.startRemembering());

/** What is preloaded: first what a press in the window itself opens (its menus and small panels), then the views this person used last,
 * then the usual ones. */
function preloaded(): (() => Promise<unknown>)[] {
  const used = usedViews();
  const views = [...used, ...AHEAD.filter((view) => !used.includes(view))].filter((view) => view !== "slides");
  const loads = views.flatMap((view) => {
    const code = CODE[view];
    // A view this person uses comes with what its files open in.
    return code ? [code.home, ...(code.file && (used.includes(view) || view === "tags") ? [code.file] : [])] : [];
  });
  return [fetchPutOff, projectHome, leftTabs, slides, ...loads.map((code) => code.load), loadSettings];
}

/** Fetches the lazy views' code in idle time, one view per idle spell.
 * Development builds skip it: Vite compiles each file when it is asked
 * for, and every view at once would slow the start. */
export function preloadViews(views?: readonly (() => Promise<unknown>)[], whenIdle: (run: () => void) => void = idle): void {
  if (!views && (import.meta.env.MODE === "test" || import.meta.env.DEV)) return;
  const queue = [...(views ?? preloaded())];
  const next = () => {
    const view = queue.shift();
    // Loading ahead of need: the view loads the same code itself when it is opened.
    if (view) void view().catch(() => {}).finally(() => whenIdle(next));
  };
  whenIdle(next);
}

function idle(run: () => void): void {
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 200);
}
