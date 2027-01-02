import "../../pages/editor/styles/tokens.css";
import "../../pages/page/page.css";
import "../../pages/page/popups.css";
import "./note-page.css";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useShallow } from "zustand/shallow";

import { lazyNow } from "../../../lib/lazy-now";
import { ErrorState } from "../../../ui/States";
import { useShell } from "../../../lib/store";
import { holdForShow } from "../../browser/show";
import { useOverWindow } from "../../../lib/use-over-window";
import type { VaultClient } from "../../../lib/vault/types";
import { ViewBoundary } from "../../../ui/ViewBoundary";
import { Wait } from "../../../ui/Wait";
import { isCaptured } from "../../annotations/captured";
import { ClashLine } from "../../clashes/ClashLine";
import { useHighlighter } from "../../annotations/highlight-actions";
import { HighlightPopHost } from "../../annotations/HighlightPopHost";
import { useTextHighlights } from "../../annotations/use-text-highlights";
import { HiddenMark } from "../../hidden-from-ai/HiddenMark";
import { PageComments } from "../../pages/comments/PageComments";
import type { LinkHow } from "../../pages/editor/links";
import { PageEditor, type PageEditorHandle } from "../../pages/editor/PageEditor";
import { PageHeader } from "../../pages/page/PageHeader";
import { PagePresenter } from "../../pages/present/PagePresenter";
import { SectionStrip } from "../../pages/present/SectionStrip";
import { usePresenting } from "../../pages/present/use-presenting";
import { hasSkillTag } from "../../skills/page";
import { useLive } from "../../live/store";
import { useHasSuggestions } from "../../suggestions/store";
import { useTags } from "../../tags/store";
import { sourceOf } from "../../sources/source-of";
import { SourceStrip } from "../../sources/SourceStrip";
import { isHomePath } from "../home-page";
import { titleOf } from "../names";
import { useVaultLanguage } from "../language/vault-language";
import { usePrefs, type PageFont } from "../prefs";
import { useWorkspace } from "../store";
import { usePaneId, useTabId } from "../pane-context";
import { isArchived } from "../project-order";
import { isLikeProject } from "../as-project";
import { noteAt } from "../tree";
import { ArchivedBanner } from "./ArchivedBanner";
import { ConflictBanner } from "./ConflictBanner";
import { useMovedOn } from "./moved-on";
import { pageFiles } from "./page-files";
import { pageDateProps } from "./page-date";
import { SubPages } from "./SubPages";
import { subPageFind } from "./sub-page-find";
import { HeadingRail } from "./HeadingRail";
import { PageFooter } from "./PageFooter";
import { PageProperties } from "./PageProperties";
import type { PageSession } from "./page-session";
import { useAgentMarks } from "./use-agent-marks";
import { useNoteSession, type LoadedNote } from "./use-note-session";
import { useTemplateFill } from "./use-template-fill";
import { useBlank, useBody, usePageEditor } from "./use-page-editor";
import { WithBody } from "./WithBody";
import { usePageHeader } from "./use-page-header";
import { useMentionSync } from "./use-mention-sync";
import { usePageLinks } from "./use-page-links";
import { usePanelTab } from "../../panel/panel-store";
import { onAhead } from "./ahead";
import { forgetPages, parseAhead } from "../../pages/editor/warm";
import { keepLayout, readLayout, setLayout, shownLayout, takeLayout, usePageLayouts } from "./page-layout";
import { CommentsColumn, fetchPageParts, RightPanel, SourcePanel } from "./page-parts";
import { TodayStrip } from "../../journal/project/TodayStrip";
import { hasProperties } from "./properties-fold";
import { pageFontSize } from "./text-size";
import { inTauri } from "../../../lib/api";
import { useSmartRunning } from "../../smart/run-switch";
import { SmartNotesBar, SmartOffLine } from "../../smart/SmartTabs";
import { useSmartSide } from "../../smart/use-smart-side";
import { useLook, useLookEnds, useLookPlace, useLookWithHistory } from "../../history/looking";
import { useStudios } from "../../studio/studios";

import { ProjectHome } from "../../projects/ProjectHome";
import { useAtTop } from "./at-top";

/** The line under the title of a page the assistant follows. */
const SkillMark = lazyNow(() => import("../../skills/SkillMark").then((m) => m.default));
/** The row of tabs over a project's page, and what an empty project can start from. */
const ProjectTabs = lazyNow(() => import("../../projects/views/ProjectTabs").then((m) => m.ProjectTabs));
const ProjectStart = lazyNow(() => import("../../projects/ProjectStart").then((m) => m.ProjectStart));
/** What Home says besides its parts, on the page that is Home. */
const OwnHomeTop = lazyNow(() => import("../../home/OwnHomeLines").then((m) => m.OwnHomeTop));
const OwnHomeFoot = lazyNow(() => import("../../home/OwnHomeLines").then((m) => m.OwnHomeFoot));
/** A smart page's view loads when the first one is opened. */
const SmartPage = lazyNow(() => import("../../smart/SmartPage").then((m) => m.SmartPage));
/** Tells of a change that came into the open page; it loads with the first one. */
const LiveBar = lazyNow(() => import("../../live/LiveBar").then((m) => m.default));
const SuggestionBar = lazyNow(() => import("../../suggestions/SuggestionBar").then((m) => m.default));
/** The page as it was, over the page; it loads when a version is first looked at. */
const LookingLayer = lazyNow(() => import("../../history/LookingLayer").then((m) => m.default));
/** The slides beside a talk; the slide engine comes with them. */
const TalkSide = lazyNow(() => import("../../talk/TalkSide").then((m) => m.default));
/** A Studio's page, shown full view; it loads when the first one is opened. */
const StudioView = lazyNow(() => import("../../studio/StudioView").then((m) => m.StudioView));

// What is read ahead of a click is sorted out ahead of it too.
onAhead(parseAhead);
fetchPageParts();
// What is remembered of pages is of the vault they are in.
useWorkspace.subscribe((now, was) => now.client !== was.client && forgetPages());

const FONTS: Record<PageFont, string> = {
  default: "var(--notion-font)",
  serif: "var(--notion-font-serif)",
  mono: "var(--notion-font-mono)",
};

/** A note from the vault as a Notion page, saved as you type. `compact`
 * is the side stack's card: no cover, footer or panels. `headless` also
 * leaves out the title and icon, for a feed that names the page itself
 * (the journal). `peek` is the whole page in a peek, without the panels
 * beside it. `linksOpen` is where a plain click on its links opens. */
export function NotePage({
  client,
  path,
  compact = false,
  headless = false,
  peek = false,
  linksOpen = "here",
}: {
  client: VaultClient;
  path: string;
  compact?: boolean;
  headless?: boolean;
  peek?: boolean;
  linksOpen?: LinkHow;
}) {
  const own = useTabId();
  /** The tab whose page this is; a page in a peek, a card or a feed is not a place of its own. */
  const tab = compact || headless || peek ? null : own;
  const place = useLookPlace();
  useLookEnds(compact || headless || peek ? null : place, path);
  const movedOn = useMovedOn(path);
  const { loaded, restart, error, again, conflict, dismissConflict, session, reload } = useNoteSession(client, path, tab);
  // A long wait can be left for the place before, in a tab that has one.
  const canLeave = useWorkspace((s) => tab !== null && s.back.length > 0);
  if (error) return <ErrorState title="This page could not be opened" message={error} safe="Nothing in the vault was changed." onRetry={again} />;
  if (!loaded || !session.current) return <Wait view label="Opening the page" onCancel={canLeave ? () => useWorkspace.getState().goBack() : undefined} />;
  return (
    <LoadedPage
      key={loaded.version}
      client={client}
      loaded={loaded}
      session={session.current}
      conflict={conflict}
      onDismissConflict={dismissConflict}
      onReload={reload}
      onRestart={restart}
      compact={compact}
      headless={headless}
      peek={peek}
      linksOpen={linksOpen}
      tab={tab}
      movedOn={movedOn}
    />
  );
}

interface LoadedPageProps {
  client: VaultClient;
  loaded: LoadedNote;
  session: PageSession;
  conflict: string | null;
  onDismissConflict: () => void;
  onReload: LoadedNoteReload;
  onRestart: (session: PageSession, body: string) => void;
  compact: boolean;
  headless: boolean;
  peek: boolean;
  linksOpen: LinkHow;
  tab: string | null;
  movedOn: ReturnType<typeof useMovedOn>;
}
type LoadedNoteReload = ReturnType<typeof useNoteSession>["reload"];

function LoadedPage({ client, loaded, session, conflict, onDismissConflict, onReload, onRestart, compact, headless, peek, linksOpen, tab, movedOn }: LoadedPageProps) {
  const { note } = loaded;
  /** As the page started: a change to its file goes into the running editor, which is not made again for it. */
  const [first] = useState(loaded);
  const journal = note.meta.kind === "journal";
  const editor = useRef<PageEditorHandle | null>(null);
  const bodyRoot = useRef<HTMLDivElement>(null);
  const font = usePrefs((s) => s.font);
  const textSize = usePrefs((s) => s.textSize);
  const pageWidth = usePrefs((s) => s.pageWidth);
  const spellcheck = usePrefs((s) => s.spellcheck);
  const defaults = useMemo(() => ({ font, textSize, pageWidth }), [font, textSize, pageWidth]);
  const opened = useMemo(() => readLayout(loaded.prefix), [loaded.prefix]);
  const own = usePageLayouts((s) => s.of.get(session)) ?? opened;
  const layout = shownLayout(own, defaults);
  // What the page is written in, for the spelling and the voice that reads it.
  const vaultLanguage = useVaultLanguage();
  const language = own.language ?? vaultLanguage ?? undefined;
  useEffect(() => {
    takeLayout(session, opened);
  }, [session, opened]);
  useEffect(() => () => keepLayout(session, null), [session]);
  const paneId = usePaneId();
  const lookPlace = useLookPlace();
  const looked = useLook(lookPlace, session.path);
  const look = compact || headless || peek ? null : looked;
  const panelOpen = useShell((s) => s.panels.includes(paneId));
  const panelTab = usePanelTab(paneId);
  useLookWithHistory(lookPlace, panelOpen && panelTab === "history");
  const sourceOpen = useShell((s) => s.sourceOpen);
  // This note's own metadata only (compared field by field): a save of any other note does not draw this page.
  const listed = useWorkspace(useShallow((s) => noteAt(s.notes, session.path)));
  const live = listed ?? note.meta;
  // The sections layout (`layout: sections`) and the page being presented.
  const smart = own.layout === "sections";
  const pageKey = live.id || session.path;
  // A page with pages in it is a project, or is shown as one.
  const tabbed = useWorkspace((s) => !compact && !headless && !peek && (live.kind === "project" ? !!live.project : own.layout !== "smart" && own.layout !== "talk" && isLikeProject(s.notes, live)));
  // A smart page (`layout: smart`): its smart view, its notes (this page) or the history of its code.
  const smartOn = own.layout === "smart" && !compact && !headless && !journal;
  // A talk (`layout: talk`): its slides stand beside the page, where it is a page of its own.
  const talkOn = own.layout === "talk" && !compact && !headless && !peek && !journal;
  const desktop = inTauri();
  const run = useSmartRunning(undefined, smartOn && desktop, session.path);
  const [side, setSide] = useSmartSide(pageKey);
  const smartOff = smartOn && desktop && run.known && !run.on;
  // A Studio (a project kind fixed when it was made) opens as its own page, full view, in place of the project home.
  const studio = useStudios((s) => !compact && !headless && !peek && live.kind === "project" && !!live.project && s.folders.has(live.project));
  const frame = useRef<HTMLDivElement>(null);
  const presenting = usePresenting(frame) !== null;
  useOverWindow(frame, presenting);
  // The chat's button, notices and web pages in other panes keep out of the show.
  useEffect(() => {
    if (presenting) return holdForShow();
  }, [presenting]);
  /** "/smart page" in the editor: the page keeps the layout in its frontmatter. */
  const keepSmart = useCallback(() => setLayout(session, "layout", "sections"), [session]);
  const scroller = useCallback(() => bodyRoot.current?.closest<HTMLElement>(".kasten-page-main") ?? null, []);
  const source = useMemo(() => (live.kind === "highlight" ? sourceOf(loaded.prefix) : null), [live.kind, loaded.prefix]);

  // Redraws the mentions when the lists they are drawn from change, once for the window however many pages are
  // open (not when this page opens: its editor is not there yet, and the other pages' mentions were drawn from the same lists).
  useMentionSync();
  // /database lists the tag databases: have them at hand before it opens.
  useEffect(() => {
    if (useTags.getState().schemas === null) void useTags.getState().load();
  }, []);

  const links = usePageLinks(client, session, linksOpen);

  const files = useMemo(() => pageFiles(client, () => session.path), [client, session]);
  const subPages = useMemo(() => subPageFind(client, () => session.path), [client, session]);
  // Properties under the title: not in the side stack's cards or a journal day.
  // What this page asks to reload goes by its own session, so an answer that comes late, after another page opened, is not taken for that page's.
  const reloadHere = useCallback<(note: Parameters<LoadedNoteReload>[0], keep?: Parameters<LoadedNoteReload>[1]) => void>((note, keep) => onReload(note, keep ?? null, session), [onReload, session]);
  const panelPage = useMemo(() => ({ client, session, onReload: reloadHere }), [client, session, reloadHere]);
  const showProps = !headless && !compact && !journal;
  const isHome = useWorkspace((s) => showProps && !peek && isHomePath(s.notes, session.path));
  // What is written on a smart page is on its other side.
  const top = useAtTop(session.path, paneId, showProps && !peek, () => smartOn && setSide("notes"));
  const { marks, agent } = useAgentMarks(client, session, loaded.prefix + loaded.body === note.text ? note.hash : null);

  const { body: typed, onBody, onArriving, onSaveFailed, editorReady, onReady, onScroll } = usePageEditor({ loaded: first, session, journal, compact, headless, editor, bodyRoot, tab, paneId, onRestart });
  const { header, freshPage, onEnterBody, onHeader, onTitleDone, onTitlePaste } = usePageHeader(loaded, session, journal, editor, editorReady);
  // A page kept from the web can be highlighted: marks over its words, kept beside it.
  const captured = !compact && !headless && isCaptured(live, loaded.prefix);
  // Only what reads the text draws again as it is typed: the section strip,
  // comments and the side panels (each through `WithBody`, so the page around them stays as it is), and the
  // highlights of a captured page, which are drawn from here.
  const body = useBody(typed, captured);
  const highlights = useTextHighlights({ client, path: session.path, editor, ready: editorReady, body, enabled: captured });
  useHighlighter(highlights, editor, frame, captured);
  const suggested = useHasSuggestions(session.path) && editorReady > 0;
  const came = useLive((s) => !!s.came[session.path]) && !suggested;
  const pickTemplate = useTemplateFill(client, session, reloadHere, live);
  const blank = useBlank(typed, !journal && !compact);

  const style = {
    "--page-font": FONTS[layout.font],
    "--page-font-size": pageFontSize(layout.text),
  } as CSSProperties;
  const shownHeader = journal ? { ...header, title: titleOf(live) } : header;

  if (studio) {
    return (
      <div ref={frame} className="kasten-page is-smart-view is-full-width" style={style}>
        <StudioView waiting={<Wait view label="Opening the Studio" />} project={live} />
      </div>
    );
  }
  // The app has not said yet whether smart pages run: a moment, not a flash of the wrong side.
  if (smartOn && desktop && !run.known) return <Wait view label="Opening the page" />;
  if (smartOn && !smartOff && side !== "notes") {
    return (
      <div ref={frame} className={`kasten-page is-smart-view${layout.width === "full" ? " is-full-width" : ""}`} style={style}>
        <ClashLine path={session.path} />
        <SmartPage waiting={<Wait view label="Opening the page" />} pagePath={session.path} pageId={live.id ?? ""} title={titleOf(live)} side={side} onSide={setSide} />
      </div>
    );
  }

  return (
    <div ref={frame} data-page={session.path} tabIndex={presenting ? -1 : undefined} className={`kasten-page${layout.width === "full" ? " is-full-width" : layout.width === "wide" ? " is-wide" : ""}${compact ? " is-compact" : ""}${headless ? " is-headless" : ""}${smart ? " is-sections" : ""}${presenting ? " is-presenting" : ""}`} style={style} lang={language}>
      {smart && !compact && !headless && !peek && <WithBody store={typed}>{(text) => <SectionStrip editor={editor} body={text} ready={editorReady} />}</WithBody>}
      <div className="kasten-page-main" onScroll={onScroll}>
        {tabbed && (
          <ProjectTabs waiting={<div className="kasten-project-tabs-wait" />} project={live} current="page" />
        )}
        {/* The panel's Details have the same headings. */}
        {!compact && !headless && !(panelOpen && !peek && panelTab === "details") && <HeadingRail root={bodyRoot} editor={editor} ready={editorReady} body={typed} />}
        {smartOn && !smartOff && <SmartNotesBar onSide={setSide} />}
        {smartOff && (
          <div className="kasten-smart-notes-bar">
            <SmartOffLine page={session.path} />
          </div>
        )}
        {conflict && <ConflictBanner copy={conflict} onDismiss={onDismissConflict} />}
        {!headless && !compact && <ClashLine path={session.path} />}
        {!headless && live.kind === "project" && isArchived(live) && <ArchivedBanner note={live} />}
        {!headless && (
          <PageHeader
            meta={shownHeader}
            onChange={onHeader}
            onEnterBody={onEnterBody}
            onTitleDone={journal ? undefined : onTitleDone}
            onTitlePaste={onTitlePaste}
            titleReadOnly={journal || session.path.startsWith("templates/")}
            autoFocusTitle={freshPage && !journal && !compact && first.keep?.caret == null}
            // Only in the pane in use, and not from a field the person went on to while the page loaded.
            mayFocusTitle={(title) => useWorkspace.getState().layout.focus === paneId && !movedOn(title)}
            onAddProperty={showProps && !hasProperties(live) && top.adding !== "property" ? () => top.onAdding("property") : undefined}
            onAddTag={showProps && live.tags.length === 0 && top.adding !== "tag" ? () => top.onAdding("tag") : undefined}
            fresh={blank}
            asked={top.dress}
            onAsked={top.onDressed}
            files={files}
            mark={<HiddenMark path={session.path} className="kasten-page-mark" iconClass="size-[18px]" />}
            spellCheck={spellcheck}
            {...pageDateProps(live, panelPage, showProps && !session.path.startsWith("templates/"))}
          />
        )}
        {!headless && hasSkillTag(live) && live.kind !== "template" && (
          <SkillMark note={live} />
        )}
        {showProps && (
          <div className="kasten-page-column kasten-head-lines">
            <PageProperties note={live} page={panelPage} adding={top.adding} onAdding={top.onAdding} />
            {live.kind === "project" && <ProjectHome project={live} />}
          </div>
        )}
        {isHome && <OwnHomeTop />}
        {!headless && source && <SourceStrip spot={source} />}
        {showProps && blank && live.kind === "project" && (
          <div className="kasten-page-column">
            <ProjectStart project={live} />
          </div>
        )}
        {/* A click in the margins or below the text writes there, a drag selects blocks (the editor's gutter). */}
        <div ref={bodyRoot} className="kasten-page-column kasten-page-body" data-editor-gutter="" spellCheck={spellcheck}>
          <PageEditor body={first.body} onChange={onBody} onArriving={onArriving} onSaveFailed={onSaveFailed} onReady={onReady} links={links} files={files} marks={marks} agent={agent} title={titleOf(live)} path={session.path} onTemplate={journal || compact ? undefined : pickTemplate} pageKey={pageKey} smart={smart} onSmartPage={keepSmart} subPageFind={compact || headless ? undefined : subPages} />
          {!compact && !journal && <SubPages note={live} body={typed} />}
          {isHome && <OwnHomeFoot body={typed} />}
          <div className="kasten-page-tail" aria-hidden="true" />
          {journal && !compact && <TodayStrip path={session.path} />}
          {!compact && <PageFooter note={live} />}
        </div>
        {!compact && !session.path.startsWith("templates/") && <PageComments client={client} path={session.path} pageKey={pageKey} editor={editor} ready={editorReady} />}
        {suggested && (
          <SuggestionBar path={session.path} editor={editor} ready={editorReady} typed={typed} />
        )}
      </div>
      {smart && !compact && !headless && !peek && <WithBody store={typed}>{(text) => <CommentsColumn client={client} path={session.path} editor={editor} ready={editorReady} body={text} />}</WithBody>}
      {talkOn && !presenting && (
        // Whatever goes wrong with the slides, the page goes on.
        <ViewBoundary place={`${session.path} slides`}>
          <TalkSide client={client} session={session} note={live} title={header.title} theme={own["slides-theme"]} body={typed} editor={editor} ready={editorReady} root={bodyRoot} />
        </ViewBoundary>
      )}
      {panelOpen && !compact && !peek && (
        <WithBody store={typed}>
          {(text) => <RightPanel note={live} body={text} root={bodyRoot} client={client} session={session} onReload={reloadHere} editor={editor} ready={editorReady} highlights={captured ? highlights : undefined} />}
        </WithBody>
      )}
      {sourceOpen && !compact && !peek && <WithBody store={typed}>{(text) => <SourcePanel session={session} client={client} body={text} />}</WithBody>}
      {captured && <HighlightPopHost model={highlights} page={frame} />}
      {came && editorReady > 0 && (
        <LiveBar client={client} session={session} editor={editor} text={typed} />
      )}
      {look && (
        <LookingLayer look={look} place={lookPlace} page={panelPage} frame={frame} files={files} links={links} pageKey={pageKey} />
      )}
      <PagePresenter root={frame} scroller={scroller} place={tab === null ? null : `${tab}:${live.id || live.path}`} />
    </div>
  );
}
