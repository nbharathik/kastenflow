import { createContext, Suspense, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";

import { LazyBoard } from "../features/boards/canvas/LazyBoard";
import { WithClashLine } from "../features/clashes/ClashLine";
import { LazyDeck } from "../features/slides/LazyDeck";
import { LazyNotePage } from "../features/workspace/page/LazyNotePage";
import { Home } from "../features/home/Home";
import { howFromView, useWorkspace, type Place } from "../features/workspace/store";
import { AgentsView, AutomationsView, BoardsHome, BrowserView, CalendarView, ChatView, CollectionsView, GraphView, HighlightsHome, History, ImportView, Inbox, JournalView, LibraryView, PdfReader, ProjectOverview, ProjectsHub, PublishedView, ReferencesView, Review, ReviewScreens, SearchView, SkillsView, SlidesHome, TagDatabase, TagsHome, Tasks, Trash } from "./lazy-views";
import { viewById } from "../plugins/contributions";
import { PluginOffView } from "../plugins/OffView";
import { usePlugins, usePluginsVersion } from "../plugins/registry";
import { ViewBoundary } from "../ui/ViewBoundary";
import { LEAST_MS } from "../ui/useDelayed";
import { Skeleton, useAfter, WAIT_MS, type SkeletonShape } from "../ui/Wait";

/** Renders a tab's place; views load their code when first opened. */
export function ViewOutlet({ place }: { place: Place }) {
  const [cover, setCover] = useState<{ shape: SkeletonShape; ms: number } | null>(null);
  return (
    <ViewBoundary place={`${place.view}:${place.path ?? ""}`}>
      <Hold.Provider value={setCover}>
        <Suspense fallback={<Pending place={place} />}>
          <View place={place} />
        </Suspense>
      </Hold.Provider>
      {cover && <Cover {...cover} onDone={() => setCover(null)} />}
    </ViewBoundary>
  );
}

/** Told when a skeleton goes that has only just come. */
const Hold = createContext<(cover: { shape: SkeletonShape; ms: number }) => void>(() => {});

/** The skeleton for the rest of its time, over the view that is there by now, so that it never flashes. */
function Cover({ shape, ms, onDone }: { shape: SkeletonShape; ms: number; onDone(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  useLayoutEffect(() => {
    // Below the pane's tabs and its row.
    if (ref.current) ref.current.style.top = `${ref.current.closest<HTMLElement>("[data-scroll-root]")?.offsetTop ?? 0}px`;
    const timer = setTimeout(() => done.current(), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return (
    <div ref={ref} className="pointer-events-none absolute inset-x-0 bottom-0 z-20 overflow-hidden bg-canvas" aria-hidden="true">
      <Skeleton shape={shape} />
    </div>
  );
}

/** The skeleton of the view being loaded, drawn only after WAIT_MS so a quick load never flashes. */
export function shapeOf(place: Place): SkeletonShape {
  if (place.view === "page") return "page";
  if (place.view === "boards" || place.view === "slides") return place.path ? (place.view === "slides" ? "deck" : "board") : "cards";
  if (place.view === "library" || place.view === "home") return "cards";
  return "list";
}

function Pending({ place }: { place: Place }) {
  const late = useAfter(WAIT_MS);
  const hold = useContext(Hold);
  const shape = shapeOf(place);
  useEffect(() => {
    if (!late) return;
    const since = performance.now();
    return () => {
      const left = LEAST_MS - (performance.now() - since);
      if (left > 16) hold({ shape, ms: left });
    };
  }, [late, hold, shape]);
  return late ? <Skeleton shape={shape} label="Opening" /> : null;
}

function View({ place }: { place: Place }) {
  const client = useWorkspace((s) => s.client);
  // A plugin's view appears and goes with the plugin.
  usePluginsVersion();
  const choice = usePlugins((s) => s.on[place.view.replace(/^plugin:/, "")]);
  if (!client) return null;
  if (place.view.startsWith("plugin:")) {
    const plugin = viewById(place.view);
    if (plugin) return <plugin.lazy place={place} />;
    // A plugin that was turned off shows its file as a row with the button that turns it on; one just turned on is on its way; one that is gone leaves its tabs on Home.
    if (choice === false) return <PluginOffView view={place.view} path={place.path} />;
    return choice === true ? null : <Home />;
  }
  switch (place.view) {
    case "home":
      return <Home />;
    case "page":
      // Not keyed by path: a rename moves the open page, which keeps its
      // editor and caret; another page reloads inside it.
      return <LazyNotePage client={client} path={place.path!} />;
    case "inbox":
      // The path "triage" opens the Inbox in triage mode.
      return <Inbox triage={place.path === "triage"} />;
    case "journal":
      return <JournalView path={place.path} />;
    case "boards":
      return place.path ? <WithClashLine key={place.path} path={place.path}><LazyBoard path={place.path} /></WithClashLine> : <BoardsHome />;
    case "slides":
      return place.path ? <WithClashLine key={place.path} path={place.path}><LazyDeck path={place.path} /></WithClashLine> : <SlidesHome />;
    case "library":
      // Ctrl+click opens a card in a tab, Shift+click on the side stack.
      return <LibraryView onOpen={(path, event) => useWorkspace.getState().openPath(path, howFromView(event))} />;
    case "tasks":
      return <Tasks />;
    case "calendar":
      return <CalendarView />;
    case "highlights":
      return place.path ? <PdfReader key={place.path} path={place.path} /> : <HighlightsHome />;
    case "tags":
      return place.path ? <TagDatabase key={place.path} tag={place.path.replace(/^#/, "")} /> : <TagsHome />;
    case "chat":
      return <ChatView />;
    case "trash":
      return <Trash />;
    case "import":
      return <ImportView />;
    case "review":
      return <Review />;
    case "history":
      return <History />;
    case "graph":
      // Around the page it was opened from, when it names one.
      return <GraphView key={place.path ?? ""} path={place.path} />;
    case "overview":
      return place.path ? <ProjectOverview key={place.path} path={place.path} /> : <Home />;
    case "projects":
      return <ProjectsHub />;
    case "web":
      // Not keyed by address: the page moves the tab's address as it goes, and keeps its view.
      return <BrowserView place={place} />;
    case "collections":
      // Not keyed by file: a rename moves the open collection, and the list keeps its place.
      return <CollectionsView path={place.path} />;
    case "search":
      return <SearchView query={place.query} />;
    case "references":
      return <ReferencesView />;
    case "published":
      return <PublishedView />;
    case "automations":
      // One of them, when the path names its file.
      return <AutomationsView path={place.path} />;
    case "agents":
      return <AgentsView />;
    case "reviews":
      // The path is the kind of review: "daily" (the default), "weekly" or `project:<folder>`.
      return <ReviewScreens path={place.path} />;
    case "skills":
      return <SkillsView />;
    default:
      return <Home />;
  }
}
