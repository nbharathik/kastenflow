import { Activity, useEffect, useState } from "react";

import { lazyNow } from "../lib/lazy-now";
import { loadNotePage } from "../features/workspace/page/LazyNotePage";
import { usePlugins } from "../plugins/registry";
import { forgetProjectSmart } from "../features/smart/availability";
import { forgetRunSwitch } from "../features/smart/run-switch";
import { usePeek } from "../features/peek/store";
import { useProjectSide } from "../features/projects/panel/side";
import { useAgentPanel } from "../features/agents/panel/state";
import { usePanels } from "../features/chat/panels/state";
import { loadPalette, PaletteHost } from "../features/workspace/overlays/palette/PaletteHost";
import { forgetChats } from "../features/chat/other-vault";
import { usePageChoice } from "../features/workspace/overlays/page-choice";
import { Toasts } from "../features/workspace/overlays/Toasts";
import { useGlobalShortcuts } from "../features/workspace/shortcuts";
import { watchAhead } from "./watch-ahead";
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
import { SlideAsksHost } from "../features/slides/find/SlideAsksHost";
import { ReplaceMount } from "../features/search/replace/ReplaceMount";
import { useSlideNumbers } from "../features/slides/slide-numbers-state";
import { useOrganise } from "../features/organise/request";
import { usePublish } from "../features/publish/request";
import { useBackRequest } from "../features/projects/back/request";
import { useExportRequest } from "../features/projects/export/request";
import { useTrashRequest } from "../features/projects/trash/request";
import { useRenameBoard } from "../features/boards/rename-request";
import { useRenameRequest } from "../features/tags/rename/request";
import { useActionDialogs } from "../features/chat/saved-actions/dialogs";
import { useSaveSetupRequest } from "../features/projects/setups/request";
import { useBackupWizard } from "../features/backup/wizard";
import { useClashView } from "../features/clashes/open";
import { watchClashes } from "../features/clashes/store";
import { useMathsDialog } from "../features/maths/dialog";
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
import { AloudHost } from "../features/aloud/AloudHost";
import { preloadViews } from "./lazy-views";
import { loadReader } from "../capture/reader";
import { fetchPutOff, laterPart } from "../lib/later";
import { Announcer } from "./Announcer";
import { LeaveFocus } from "./focus-mode";
import { Panes } from "./Panes";
import { Watchers } from "./Watchers";
import { MovePicker } from "./move-picker";
import { StatusLists, useNoStatusBar } from "./StatusAway";
import { goToPage, watchParts } from "./parts";

/** Fetched when it is first shown, and not already while the window rests. */
const WHEN_ASKED = { ahead: false };

// The AI button comes after the first frame and the chat's own code when it is first opened; What's new loads when a release is shown.
const ChatHost = laterPart(() => import("../features/chat/ChatHost").then((m) => m.default), WHEN_ASKED);
// The AI panels beside the pages load when the first one is opened (the list of open panels is all that stays here).
const AiPanels = lazyNow(() => import("../features/chat/panels/AiPanels").then((m) => m.default));
const WhatsNew = laterPart(() => import("../features/updates/WhatsNew").then((m) => m.default), WHEN_ASKED);
// The diagram host (the editor in a modal, pictures drawn again off screen) loads only once a diagram asks for it.
const DiagramHost = laterPart(() => import("../features/diagrams/DiagramHost").then((m) => m.default), WHEN_ASKED);
// The storyboard of a page and "turn slide numbers off in every deck" bring the slide engine: they load when one is asked for.
const SlidesOverlays = laterPart(() => import("../features/slides/SlidesOverlays").then((m) => m.default), WHEN_ASKED);
// The panel of an animation, the gallery and the box that asks for one load when one is opened.
const AnimationDialogs = laterPart(() => import("../features/animations/Dialogs").then((m) => m.default), WHEN_ASKED);
const AllowGenerator = laterPart(() => import("../features/slides/generator/AllowDialog").then((m) => m.default), WHEN_ASKED);
// "Add a paper" and "Compare papers" load when one is asked for.
const ResearchOverlays = laterPart(() => import("../features/references/ResearchOverlays").then((m) => m.default), WHEN_ASKED);
// "Your maths commands" loads KaTeX, for its drawings, when it is asked for.
const MathsDialog = laterPart(() => import("../features/maths/MathsDialog").then((m) => m.default), WHEN_ASKED);
// The export window (a page or a project as a PDF, a Word file, a web page, Markdown, a bundle) loads when it is asked for.
const ExportWindow = laterPart(() => import("../features/export/window/ExportWindow").then((m) => m.default), WHEN_ASKED);
const ProjectBackDialog = laterPart(() => import("../features/projects/back/ProjectBackDialog").then((m) => m.default), WHEN_ASKED);
// "Publish to the web", with the preview of what goes out, loads when it is asked for.
const PublishDialog = laterPart(() => import("../features/publish/PublishDialog").then((m) => m.default), WHEN_ASKED);
// "Tidy this project" and the look at an agent's plan, with its two trees.
const OrganiseDialog = laterPart(() => import("../features/organise/OrganiseDialog").then((m) => m.default), WHEN_ASKED);
// The question before a project goes to the trash, with all that would go.
const TrashProject = laterPart(() => import("../features/projects/trash/TrashProject").then((m) => m.default), WHEN_ASKED);
const RenameBoard = laterPart(() => import("../features/boards/RenameBoard").then((m) => m.default), WHEN_ASKED);
const RenameTag = laterPart(() => import("../features/tags/rename/RenameTag").then((m) => m.default), WHEN_ASKED);
const SaveSetup = laterPart(() => import("../features/projects/setups/SaveSetup").then((m) => m.default), WHEN_ASKED);
const ActionDialogs = laterPart(() => import("../features/chat/saved-actions/ActionDialogs").then((m) => m.default), WHEN_ASKED);
// The question before the app closes with something not saved, and the list of words an earlier run could not save.
/** A project's overview over the view at hand. */
const ProjectSide = laterPart(() => import("../features/projects/panel/ProjectSide").then((m) => m.default));
// The question before a tab closes in which something still works.
const CloseQuestion = laterPart(() => import("../features/workspace/overlays/CloseQuestion").then((m) => m.CloseQuestion));
// The choice between two computers' versions of a page.
const ClashDialog = laterPart(() => import("../features/clashes/ClashDialog").then((m) => m.default), WHEN_ASKED);
const ShowMe = laterPart(() => import("../features/start-here/ShowMe").then((m) => m.default), WHEN_ASKED);
const LeaveQuestion = laterPart(() => import("../features/workspace/page/LeaveQuestion").then((m) => m.LeaveQuestion));
const KeptWords = laterPart(() => import("../features/workspace/page/KeptWords").then((m) => m.KeptWords), WHEN_ASKED);
// "Keep your notes safe", the guided backup setup, loads when it is asked for.
const BackupWizard = laterPart(() => import("../features/backup/wizard/WizardHost").then((m) => m.default), WHEN_ASKED);
// The template gallery (with the starter kits and its previews) loads when it is opened.
const TemplateGallery = laterPart(() => import("../features/templates/TemplateGallery").then((m) => m.TemplateGallery));
// What is not on the first frame loads when it is first shown, or before that while the window rests: the shortcuts list, the side
// stack and a page peek; the vault chooser and its like only when asked for.
const ShortcutsHelp = laterPart(() => import("../features/workspace/overlays/ShortcutsHelp").then((m) => m.ShortcutsHelp));
const VaultChooser = laterPart(() => import("../features/vaults/VaultChooser").then((m) => m.VaultChooser), WHEN_ASKED);
const SwitchVault = laterPart(() => import("../features/vaults/SwitchVault").then((m) => m.default), WHEN_ASKED);
const RescueOverlays = laterPart(() => import("../features/rescue/RescueOverlays").then((m) => m.RescueOverlays), WHEN_ASKED);
const SideStack = laterPart(() => import("../features/stack/SideStack").then((m) => m.SideStack));
const PagePeek = laterPart(() => import("./peek/PagePeek").then((m) => m.PagePeek));
// How much agents may do, at the side of the view.
const AgentPanel = laterPart(() => import("../features/agents/panel/AgentPanel").then((m) => m.default), WHEN_ASKED);
const PageChooser = laterPart(() => import("../features/workspace/overlays/PageChooser").then((m) => m.default), WHEN_ASKED);
const QuickNote = laterPart(() => import("../features/workspace/views/QuickNote").then((m) => m.QuickNote));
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
  const choosingPage = usePageChoice((s) => s.question !== null);
  const gallery = useShell((s) => s.gallery);
  const stackOpen = useWorkspace((s) => s.stackOpen);
  // Once a page was looked at beside, the peek stays mounted: it slides out after it is closed.
  const peeking = usePeek((s) => s.peek !== null);
  const [peeked, setPeeked] = useState(false);
  if (peeking && !peeked) setPeeked(true);
  // The same for the agent settings, which stand in the same place.
  const settingAgents = useAgentPanel((s) => s.open);
  const [setAgents, setSetAgents] = useState(false);
  if (settingAgents && !setAgents) setSetAgents(true);
  const projectAtSide = useProjectSide((s) => s.path !== null);
  const panelsOpen = usePanels((s) => s.list.length > 0);
  const ready = useWorkspace((s) => s.ready);
  const problem = useWorkspace((s) => s.problem);
  const choosing = useWorkspace((s) => s.choosing);
  const whatsNew = useUpdates((s) => s.open);
  const diagramsWork = useDiagramHost((s) => s.modal !== null || s.picker !== null || s.renaming !== null || s.queue.length > 0 || s.pngs.length > 0);
  const storyboarding = useStoryboard((s) => s.request !== null || s.choosing !== null);
  const numbering = useSlideNumbers((s) => s.open);
  const slidesDialog = storyboarding || numbering;
  const addingPaper = usePaperDialog((s) => s.request !== null);
  const writingMaths = useMathsDialog((s) => s.open);
  const comparing = useCompareDialog((s) => s.request !== null);
  const takingBack = useBackRequest((s) => s.project !== null);
  const exporting = useExportRequest((s) => s.request !== null);
  const publishing = usePublish((s) => s.request !== null);
  const organising = useOrganise((s) => s.request !== null);
  const trashing = useTrashRequest((s) => s.request !== null);
  const renamingBoard = useRenameBoard((s) => s.request !== null);
  const renamingTag = useRenameRequest((s) => s.request !== null);
  const actionDialog = useActionDialogs((s) => s.saving !== null || s.asking !== null);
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
      <Watchers />
      {/* The first Tab stop: past the sidebar and the tabs in one press. Out of sight until it has the focus. */}
      {ready && !choosing && !problem && (
        <button type="button" className="kasten-skip" onClick={() => goToPage()}>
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
              <VaultChooser problem={problem} />
            </div>
          ) : problem ? (
            <Problem text={problem} />
          ) : (
            <div className="relative flex min-h-0 flex-1" data-window-room>
              {/* A page beside the panes takes its room from them alone. */}
              <div className="relative flex min-h-0 min-w-0 flex-1 overflow-clip" data-peek-room>
                <Panes />
                {peeked && <PagePeek />}
                {setAgents && <AgentPanel />}
              </div>
              {/* Out of sight in focus mode, and as they were after it. */}
              <Activity mode={focusMode ? "hidden" : "visible"}>
                {stackOpen && <SideStack />}
                {panelsOpen && (
                  <ViewBoundary place="ai-panels">
                    <AiPanels />
                  </ViewBoundary>
                )}
              </Activity>
              <ChatHost />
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
        <SwitchVault />
      )}
      {quickNote && <QuickNote />}
      {shortcutsOpen && (
        <ShortcutsHelp />
      )}
      {moving && <MovePicker path={moving} />}
      {choosingPage && (
        <PageChooser />
      )}
      {gallery && (
        <TemplateGallery />
      )}
      {projectAtSide && (
        <ProjectSide />
      )}
      <OpenMenuHost />
      <OpenButton />
      <ReplaceMount />
      {diagramsWork && (
        <DiagramHost />
      )}
      {askingToRun && (
        <AllowGenerator />
      )}
      {animationOpen && (
        <AnimationDialogs />
      )}
      {slidesDialog && (
        <SlidesOverlays />
      )}
      <SlideAsksHost />
      {(addingPaper || comparing) && (
        <ResearchOverlays />
      )}
      {writingMaths && (
        <MathsDialog />
      )}
      {exporting && (
        <ExportWindow />
      )}
      {takingBack && (
        <ProjectBackDialog />
      )}
      {publishing && (
        <PublishDialog />
      )}
      {organising && (
        <OrganiseDialog />
      )}
      {trashing && (
        <TrashProject />
      )}
      {renamingBoard && (
        <RenameBoard />
      )}
      {renamingTag && (
        <RenameTag />
      )}
      {actionDialog && (
        <ActionDialogs />
      )}
      {savingSetup && (
        <SaveSetup />
      )}
      {settingUpBackup && (
        <BackupWizard />
      )}
      {settlingClash && ready && (
        <ClashDialog />
      )}
      {whatsNew && (
        <WhatsNew />
      )}
      {lookingAtKept && (
        <KeptWords />
      )}
      {closing && (
        <CloseQuestion />
      )}
      {rescuing && (
        <RescueOverlays />
      )}
      {leaving && (
        <LeaveQuestion />
      )}
      {showing && (
        <ShowMe />
      )}
      <Toasts />
      <Announcer />
      <Tooltips />
      <KeyHints />
      <AloudHost />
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
