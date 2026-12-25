import { lazy, Suspense, useEffect, useState } from "react";

import { loadNotePage } from "../features/workspace/page/LazyNotePage";
import { usePlugins } from "../plugins/registry";
import { forgetProjectSmart } from "../features/smart/availability";
import { forgetRunSwitch } from "../features/smart/run-switch";
import { usePeek } from "../features/peek/store";
import { useProjectSide } from "../features/projects/panel/side";
import { usePanels } from "../features/chat/panels/state";
import { loadPalette, PaletteHost } from "../features/workspace/overlays/palette/PaletteHost";
import { forgetChats } from "../features/chat/other-vault";
import { Toasts } from "../features/workspace/overlays/Toasts";
import { useGlobalShortcuts } from "../features/workspace/shortcuts";
import { watchAhead } from "./watch-ahead";
import { useWindowTitle } from "./window-title";
import { useActivityWatch } from "../features/health/activity-now";
import { useBackupWatch } from "../features/backup/use-backup-status";
import { askAboutMove, useRescue } from "../features/rescue/state";
import { useWeeklyCheck } from "../features/workspace/weekly-check";
import { startLive } from "../features/workspace/status";
import { useKeepSafeStep } from "../features/backup/told-up-front";
import { useDesktopEvents } from "./desktop-events";
import { inTauri } from "../lib/api";
import { Button } from "../ui/Button";
import { useWorkspace } from "../features/workspace/store";
import { connectVault, type Connection } from "../features/workspace/vault";
import { useShell } from "../lib/store";
import { useFileDropGuard } from "./file-drops";
import { useWebLinks } from "./web-links";
import { useMouseNavigation } from "./mouse-nav";
import { useSystemMenu } from "./native-menu";
import { useWritesOnClose } from "../features/workspace/page/close-writes";
import { useKeptWords, useKeptWordsAtStart } from "../features/workspace/page/kept-words";
import { useLeaving } from "../features/workspace/page/leaving";
import { useAnimationDialog } from "../features/animations/open";
import { useCloseQuestion } from "../features/workspace/before-close";
import { useDrawForAgents } from "../features/diagrams/draw-png";
import { useDrawSlidesForAgents } from "../features/slides/draw-slides";
import { useAsking } from "../features/slides/generator/ask-state";
import { drawForAgents, useCheckAnimationsForAgents } from "../features/animations/listener";
import { useRunGeneratorsForAgents } from "../features/slides/generator/listener";
import { useSelectionShare } from "../features/chat/selection/sharing";
import { useShowWhenDrawn } from "./window-ready";
import { useStartWatch } from "../features/start-here/model";
import { useShown } from "../features/start-here/show-me";
import { ExampleBar } from "../features/vaults/ExampleBar";
import { KeyHints } from "../features/key-hints/KeyHints";
import { useFirstPage } from "../features/vaults/first-page";
import { useVaultSwitch } from "../features/vaults/switch";
import { useSettingsJump } from "../features/workspace/views/settings/jump";
import { SettingsWindow } from "../features/workspace/views/settings/SettingsWindow";
import { keepPlaceInLists } from "../ui/place";
import { Tooltips } from "../ui/Tooltips";
import { ViewBoundary } from "../ui/ViewBoundary";
import { useStoryboard } from "../features/pages/present/storyboard/state";
import { ReplaceMount } from "../features/search/replace/ReplaceMount";
import { useSlideNumbers } from "../features/slides/slide-numbers-state";
import { usePublish } from "../features/publish/request";
import { useExportRequest } from "../features/projects/export/request";
import { useTrashRequest } from "../features/projects/trash/request";
import { useRenameBoard } from "../features/boards/rename-request";
import { useRenameRequest } from "../features/tags/rename/request";
import { useSaveSetupRequest } from "../features/projects/setups/request";
import { useBackupWizard } from "../features/backup/wizard";
import { useClashView } from "../features/clashes/open";
import { watchClashes } from "../features/clashes/store";
import { useMathsDialog } from "../features/maths/commands";
import { usePaperDialog } from "../features/references/add-state";
import { useCompareDialog } from "../features/sources/compare/compare-state";
import { OpenButton } from "./open-button";
import { OpenMenuHost } from "./open-menu";
import { useDiagramHost } from "../features/diagrams/host-store";
import { useUpdates } from "../features/updates/store";
import { useUpdatesAtStart } from "../features/updates/start";
import { useSidebarShown } from "./sidebar/shown";
import { SidebarDock } from "./sidebar/SidebarDock";
import { StatusBar } from "./StatusBar";
import { preloadViews } from "./lazy-views";
import { loadReader } from "../capture/reader";
import { fetchPutOff, laterPart } from "../lib/later";
import { Announcer } from "./Announcer";
import { LeaveFocus } from "./focus-mode";
import { Panes } from "./Panes";
import { MovePicker } from "./move-picker";
import { StatusLists, useNoStatusBar } from "./StatusAway";
import { goToPage, watchParts } from "./parts";

// The AI button comes after the first frame and the chat's own code when it is first opened; What's new loads when a release is shown.
const ChatHost = lazy(() => import("../features/chat/ChatHost"));
// The AI panels beside the pages load when the first one is opened (the list of open panels is all that stays here).
const AiPanels = lazy(() => import("../features/chat/panels/AiPanels"));
const WhatsNew = lazy(() => import("../features/updates/WhatsNew"));
// The diagram host (the editor in a modal, pictures drawn again off screen) loads only once a diagram asks for it.
const DiagramHost = lazy(() => import("../features/diagrams/DiagramHost"));
// The storyboard of a page and "turn slide numbers off in every deck" bring the slide engine: they load when one is asked for.
const SlidesOverlays = lazy(() => import("../features/slides/SlidesOverlays"));
// The panel of an animation, the gallery and the box that asks for one load when one is opened.
const AnimationDialogs = lazy(() => import("../features/animations/Dialogs"));
const AllowGenerator = lazy(() => import("../features/slides/generator/AllowDialog"));
// "Add a paper" and "Compare papers" load when one is asked for.
const ResearchOverlays = lazy(() => import("../features/references/ResearchOverlays"));
// "Your maths commands" loads KaTeX, for its drawings, when it is asked for.
const MathsDialog = lazy(() => import("../features/maths/MathsDialog"));
// "Export a project" (a bundle in a folder) loads when it is asked for.
const ExportProject = lazy(() => import("../features/projects/export/ExportProject"));
// "Publish to the web", with the preview of what goes out, loads when it is asked for.
const PublishDialog = lazy(() => import("../features/publish/PublishDialog"));
// The question before a project goes to the trash, with all that would go.
const TrashProject = lazy(() => import("../features/projects/trash/TrashProject"));
const RenameBoard = lazy(() => import("../features/boards/RenameBoard"));
const RenameTag = lazy(() => import("../features/tags/rename/RenameTag"));
const SaveSetup = lazy(() => import("../features/projects/setups/SaveSetup"));
// The question before the app closes with something not saved, and the list of words an earlier run could not save.
/** A project's overview over the view at hand. */
const ProjectSide = lazy(() => import("../features/projects/panel/ProjectSide"));
const LeaveQuestion = lazy(() => import("../features/workspace/page/LeaveQuestion").then((m) => ({ default: m.LeaveQuestion })));
const KeptWords = lazy(() => import("../features/workspace/page/KeptWords").then((m) => ({ default: m.KeptWords })));
// The question before a tab closes in which something still works.
const CloseQuestion = lazy(() => import("../features/workspace/overlays/CloseQuestion").then((m) => ({ default: m.CloseQuestion })));
// "Keep your notes safe", the guided backup setup, loads when it is asked for.
const BackupWizard = lazy(() => import("../features/backup/wizard/WizardHost"));
// The choice between two computers' versions of a page.
const ClashDialog = lazy(() => import("../features/clashes/ClashDialog"));
// The template gallery (with the starter kits and its previews) loads when it is opened.
const TemplateGallery = lazy(() => import("../features/templates/TemplateGallery").then((m) => ({ default: m.TemplateGallery })));
// What is not on the first frame loads when it is first shown: the box for a quick note, the shortcuts list, the vault chooser, the side stack and a page peek.
const QuickNote = laterPart(() => import("../features/workspace/views/QuickNote").then((m) => m.QuickNote));
const ShortcutsHelp = lazy(() => import("../features/workspace/overlays/ShortcutsHelp").then((m) => ({ default: m.ShortcutsHelp })));
const ShowMe = lazy(() => import("../features/start-here/ShowMe"));
const VaultChooser = lazy(() => import("../features/vaults/VaultChooser").then((m) => ({ default: m.VaultChooser })));
const SwitchVault = lazy(() => import("../features/vaults/SwitchVault"));
const RescueOverlays = lazy(() => import("../features/rescue/RescueOverlays").then((m) => ({ default: m.RescueOverlays })));
const SideStack = lazy(() => import("../features/stack/SideStack").then((m) => ({ default: m.SideStack })));
const PagePeek = lazy(() => import("./peek/PagePeek").then((m) => ({ default: m.PagePeek })));

/** Loads the rest of Ctrl+K while the window is idle, then loads and warms the page
 * editor, so the first page opens at once instead of waiting for the editor's code. */
function preloadEditor(): void {
  if (import.meta.env.MODE === "test") return;
  const load = () =>
    // What a press opens comes first: Ctrl+K and a quick note do not wait for the editor.
    void Promise.all([loadPalette(), fetchPutOff(), loadReader()])
      // Not there now: a press asks for it again, and says so if it cannot.
      .catch(() => {})
      .then(() => loadNotePage())
      .then(() => import("../features/pages/editor/warm"))
      .then((warm) => warm.warmEditor())
      // Warming ahead of need: the page loads the same code itself when it is opened.
      .catch(() => {});
  if (typeof window.requestIdleCallback === "function") window.requestIdleCallback(load, { timeout: 2000 });
  else setTimeout(load, 300);
}

export interface AppShellProps {
  /** Opens this instead of the vault the environment names (tests). */
  connect?: () => Promise<Connection>;
}

export function AppShell({ connect = connectVault }: AppShellProps) {
  const sidebarShown = useSidebarShown();
  const focusMode = useShell((s) => s.focusMode);
  const shortcutsOpen = useShell((s) => s.shortcutsOpen);
  const quickNote = useShell((s) => s.quickNote);
  const settingsOpen = useSettingsJump((s) => s.open);
  const animationOpen = useAnimationDialog((s) => s.dialog !== null);
  const showing = useShown((s) => s.step !== null);
  const switching = useVaultSwitch((s) => s.open);
  const moving = useShell((s) => s.moving);
  const gallery = useShell((s) => s.gallery);
  const stackOpen = useWorkspace((s) => s.stackOpen);
  // Once a page was looked at beside, the peek stays mounted: it slides out after it is closed.
  const peeking = usePeek((s) => s.peek !== null);
  const [peeked, setPeeked] = useState(false);
  if (peeking && !peeked) setPeeked(true);
  const projectAtSide = useProjectSide((s) => s.path !== null);
  const panelsOpen = usePanels((s) => s.list.length > 0);
  const ready = useWorkspace((s) => s.ready);
  const problem = useWorkspace((s) => s.problem);
  const choosing = useWorkspace((s) => s.choosing);
  const whatsNew = useUpdates((s) => s.open);
  const diagramsWork = useDiagramHost((s) => s.modal !== null || s.picker !== null || s.queue.length > 0 || s.pngs.length > 0);
  const storyboarding = useStoryboard((s) => s.request !== null || s.choosing !== null);
  const numbering = useSlideNumbers((s) => s.open);
  const slidesDialog = storyboarding || numbering;
  const addingPaper = usePaperDialog((s) => s.request !== null);
  const writingMaths = useMathsDialog((s) => s.open);
  const comparing = useCompareDialog((s) => s.request !== null);
  const exporting = useExportRequest((s) => s.request !== null);
  const publishing = usePublish((s) => s.request !== null);
  const trashing = useTrashRequest((s) => s.request !== null);
  const renamingBoard = useRenameBoard((s) => s.request !== null);
  const renamingTag = useRenameRequest((s) => s.request !== null);
  const savingSetup = useSaveSetupRequest((s) => s.request !== null);
  const settingUpBackup = useBackupWizard((s) => s.open);
  const settlingClash = useClashView((s) => s.open);
  const lookingAtKept = useKeptWords((s) => s.open);
  const leaving = useLeaving((s) => s.asked !== null);
  const closing = useCloseQuestion((s) => s.asked !== null);
  const noStatusBar = useNoStatusBar();
  const rescuing = useRescue((s) => s.asking !== null);
  useStartWatch();
  useGlobalShortcuts();
  useActivityWatch();
  useBackupWatch();
  useWindowTitle();
  useWeeklyCheck();
  useFileDropGuard();
  useWebLinks();
  useMouseNavigation();
  useSystemMenu();
  useWritesOnClose();
  useKeptWordsAtStart();
  // What an agent asks of the window through the app: a diagram drawn as a PNG, and the selection it reads.
  useDrawForAgents();
  // Slides drawn as pictures, and the size of a deck's words, for the same agents.
  useDrawSlidesForAgents();
  // The code of a code picture, run for an agent in a sandbox, and the question whether agent-written code may run.
  useRunGeneratorsForAgents();
  // An animation an agent writes, run out of sight so that it hears what is wrong with it and sees what it made.
  useCheckAnimationsForAgents();
  const askingToRun = useAsking();
  useSelectionShare();
  useShowWhenDrawn();
  useUpdatesAtStart();
  useDesktopEvents();
  useFirstPage();
  useKeepSafeStep();
  useEffect(() => {
    const stops = [keepPlaceInLists(), watchParts(), watchAhead(), watchClashes()];
    return () => stops.forEach((stop) => stop());
  }, []);

  useEffect(() => {
    let cancelled = false;
    let stopLive: (() => void) | null = null;
    let stopLook: (() => void) | null = null;
    connect().then(
      async (connection) => {
        if (cancelled) return;
        await useWorkspace.getState().connect(connection);
        if (!cancelled && connection.client) {
          stopLive = startLive(connection.client);
          void askAboutMove(connection.client);
          // It waits a few seconds anyway, so it is no part of the window's start.
          void import("../features/backup/look").then((m) => {
            if (!cancelled) stopLook = m.startBackupLook();
          }, () => {
            // Its file could not be read: the scheduled backup goes on without the window.
          });
        }
        if (!cancelled) {
          preloadEditor();
          if (connection.client) drawForAgents(connection.client);
          preloadViews();
          // Smart pages are on or off for each vault, so what was heard before this connection is forgotten.
          forgetRunSwitch();
          forgetProjectSmart();
          // What of this vault is on the web, for the menus. The list says so when it cannot be read.
          usePublish.getState().forget();
          void usePublish.getState().load().catch(() => {});
          // The AI panels and chats belong to the vault they were opened in (a page of the same path in this one is another page).
          usePanels.getState().clear();
          forgetChats();
          void usePlugins.getState().sync();
        }
      },
      (err: unknown) => !cancelled && void useWorkspace.getState().connect({ client: null, problem: String(err) }),
    );
    return () => {
      cancelled = true;
      stopLive?.();
      stopLook?.();
    };
  }, [connect]);

  return (
    <div className="flex h-full flex-col">
      {/* The first Tab stop: past the sidebar and the tabs in one press. Out of sight until it has the focus. */}
      {ready && !choosing && !problem && (
        <button type="button" className="kasten-skip" onClick={goToPage}>
          Go to the page
        </button>
      )}
      <ExampleBar />
      <div className="flex min-h-0 flex-1">
        {!choosing && <SidebarDock open={sidebarShown && !focusMode} edge={!focusMode} />}
        <main className="flex min-w-0 flex-1 flex-col">
          {focusMode && ready && !choosing && !problem && <LeaveFocus />}
          {!ready ? (
            <p className="p-8 text-14 text-muted">Opening your notes…</p>
          ) : choosing ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Suspense fallback={null}>
                <VaultChooser problem={problem} />
              </Suspense>
            </div>
          ) : problem ? (
            <Problem text={problem} />
          ) : (
            <div className="relative flex min-h-0 flex-1">
              {/* A page beside the panes takes its room from them alone. */}
              <div className="relative flex min-h-0 min-w-0 flex-1 overflow-clip" data-peek-closes>
                <Panes />
                {peeked && (
                  <Suspense fallback={null}>
                    <PagePeek />
                  </Suspense>
                )}
              </div>
              {stackOpen && !focusMode && (
                <Suspense fallback={null}>
                  <SideStack />
                </Suspense>
              )}
              {panelsOpen && !focusMode && (
                <ViewBoundary place="ai-panels">
                  <Suspense fallback={null}>
                    <AiPanels />
                  </Suspense>
                </ViewBoundary>
              )}
              <Suspense fallback={null}>
                <ChatHost />
              </Suspense>
            </div>
          )}
        </main>
      </div>
      {!noStatusBar && <StatusBar />}
      <StatusLists />
      <PaletteHost />
      {/* Only over an open vault: the first-run screen has nothing to set yet. */}
      {settingsOpen && ready && !choosing && !problem && (
        <SettingsWindow />
      )}
      {switching && (
        <Suspense fallback={null}>
          <SwitchVault />
        </Suspense>
      )}
      {quickNote && <QuickNote />}
      {shortcutsOpen && (
        <Suspense fallback={null}>
          <ShortcutsHelp />
        </Suspense>
      )}
      {moving && <MovePicker path={moving} />}
      {gallery && (
        <Suspense fallback={null}>
          <TemplateGallery />
        </Suspense>
      )}
      {projectAtSide && (
        <Suspense fallback={null}>
          <ProjectSide />
        </Suspense>
      )}
      <OpenMenuHost />
      <OpenButton />
      <ReplaceMount />
      {diagramsWork && (
        <Suspense fallback={null}>
          <DiagramHost />
        </Suspense>
      )}
      {askingToRun && (
        <Suspense fallback={null}>
          <AllowGenerator />
        </Suspense>
      )}
      {animationOpen && (
        <Suspense fallback={null}>
          <AnimationDialogs />
        </Suspense>
      )}
      {slidesDialog && (
        <Suspense fallback={null}>
          <SlidesOverlays />
        </Suspense>
      )}
      {(addingPaper || comparing) && (
        <Suspense fallback={null}>
          <ResearchOverlays />
        </Suspense>
      )}
      {writingMaths && (
        <Suspense fallback={null}>
          <MathsDialog />
        </Suspense>
      )}
      {exporting && (
        <Suspense fallback={null}>
          <ExportProject />
        </Suspense>
      )}
      {publishing && (
        <Suspense fallback={null}>
          <PublishDialog />
        </Suspense>
      )}
      {trashing && (
        <Suspense fallback={null}>
          <TrashProject />
        </Suspense>
      )}
      {renamingBoard && (
        <Suspense fallback={null}>
          <RenameBoard />
        </Suspense>
      )}
      {renamingTag && (
        <Suspense fallback={null}>
          <RenameTag />
        </Suspense>
      )}
      {savingSetup && (
        <Suspense fallback={null}>
          <SaveSetup />
        </Suspense>
      )}
      {settingUpBackup && (
        <Suspense fallback={null}>
          <BackupWizard />
        </Suspense>
      )}
      {settlingClash && ready && (
        <Suspense fallback={null}>
          <ClashDialog />
        </Suspense>
      )}
      {whatsNew && (
        <Suspense fallback={null}>
          <WhatsNew />
        </Suspense>
      )}
      {lookingAtKept && (
        <Suspense fallback={null}>
          <KeptWords />
        </Suspense>
      )}
      {closing && (
        <Suspense fallback={null}>
          <CloseQuestion />
        </Suspense>
      )}
      {rescuing && (
        <Suspense fallback={null}>
          <RescueOverlays />
        </Suspense>
      )}
      {leaving && (
        <Suspense fallback={null}>
          <LeaveQuestion />
        </Suspense>
      )}
      {showing && (
        <Suspense fallback={null}>
          <ShowMe />
        </Suspense>
      )}
      <Toasts />
      <Announcer />
      <Tooltips />
      <KeyHints />
    </div>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <section className="mx-auto mt-24 max-w-md px-6 text-center">
      <h1 className="text-20 font-semibold">No vault open</h1>
      <p className="mt-2 text-14 text-muted">{text}</p>
      <div className="mt-5 flex justify-center gap-2">
        {/* Everything is read again from the start: a drive that is back, a file put right. */}
        <Button tone="primary" onClick={() => location.reload()}>
          Try again
        </Button>
        {inTauri() && (
          <Button icon="folder" onClick={() => useWorkspace.setState({ choosing: true })}>
            Choose a vault
          </Button>
        )}
      </div>
    </section>
  );
}
