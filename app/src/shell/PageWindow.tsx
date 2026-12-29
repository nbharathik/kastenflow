import { invoke } from "@tauri-apps/api/core";
import { Suspense, lazy, useEffect } from "react";

import { AloudHost } from "../features/aloud/AloudHost";
import { useDiagramHost } from "../features/diagrams/host-store";
import { SlideAsksHost } from "../features/slides/find/SlideAsksHost";
import { Toasts } from "../features/workspace/overlays/Toasts";
import { flushBeforeLeaving } from "../features/workspace/page/open-page";
import { answerForWindow, writeWaiting } from "../features/workspace/page/before-exit";
import { notSavedWords } from "../features/workspace/page/not-saved";
import { writeUnsavedNow } from "../features/workspace/page/unsaved";
import { PaneContext } from "../features/workspace/pane-context";
import { startLive } from "../features/workspace/status";
import { useWorkspace, type Place } from "../features/workspace/store";
import { goSteps, stepBack } from "../features/workspace/step";
import { activeTab, focusedPane } from "../features/workspace/tabs";
import { connectVault, type Connection } from "../features/workspace/vault";
import { inTauri } from "../lib/api";
import { listenHere } from "../lib/listen-here";
import { usePlugins } from "../plugins/registry";
import { IconButton } from "../ui/Button";
import { Tooltips } from "../ui/Tooltips";
import { Announcer } from "./Announcer";
import { useFileDropGuard } from "./file-drops";
import { useMouseNavigation } from "./mouse-nav";
import { PaneBody } from "./PaneBody";
import { useWebLinks } from "./web-links";
import { useWindowTitle } from "./window-title";
import "./page-window.css";

const DiagramHost = lazy(() => import("../features/diagrams/DiagramHost"));

/** What the window last said it could not save: closed again with the same, it goes. */
let said: string | null = null;

/** Writes what is waiting in the window, then closes it. What cannot be saved is said, and closing it by its button again closes it all the same. */
async function writeThenClose(): Promise<void> {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  const writing = writeWaiting();
  // On this computer at once, for a save that takes longer than the window is given.
  writeUnsavedNow();
  const { files, busy } = await writing;
  const what = files.length > 0 ? notSavedWords(files) : busy ? "Something is still being saved" : null;
  // Nothing more can be written: if this fails the window stays, and its button closes it again.
  if (what === null || what === said) return void invoke("page_window_close").catch(() => {});
  said = what;
  // Unheard, the window counts as one that does not answer, and its button closes it.
  void invoke("page_window_stay").catch(() => {});
  useWorkspace.getState().toast(`${what}. Close the window again to close it all the same; what you typed is kept on this computer.`, "failed");
}

function useWriteThenClose(): void {
  useEffect(() => {
    if (!inTauri()) {
      const hide = () => void flushBeforeLeaving();
      window.addEventListener("pagehide", hide);
      return () => window.removeEventListener("pagehide", hide);
    }
    const listening = listenHere("kasten://page-closing", () => void writeThenClose());
    const stopAnswering = answerForWindow();
    return () => {
      stopAnswering();
      void listening.then((stop) => stop(), () => {});
    };
  }, []);
}

/** The keys of a window without tabs: back, forward, and close where the browser does not. */
function useKeys(): void {
  useEffect(() => {
    const press = (event: KeyboardEvent): void => {
      if (event.defaultPrevented) return;
      if (event.altKey && event.key === "ArrowLeft") stepBack();
      else if (event.altKey && event.key === "ArrowRight") goSteps("forward");
      else if (inTauri() && (event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === "w") void writeThenClose();
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
}

/** Whether a link led here from another place: the empty start before the first place is not one. */
const cameFrom = (tab: ReturnType<typeof activeTab>): boolean => tab.back.some((step) => step.path !== undefined);

/** One page, whiteboard or deck in a window of its own. A link followed in it opens in it, and Back leads back. */
export function PageWindow({ place, connect = connectVault }: { place: Place; connect?: () => Promise<Connection> }) {
  const ready = useWorkspace((s) => s.ready);
  const problem = useWorkspace((s) => s.problem);
  const layout = useWorkspace((s) => s.layout);
  const diagramsWork = useDiagramHost((s) => s.modal !== null || s.renaming !== null || s.queue.length > 0 || s.pngs.length > 0);
  useWindowTitle();
  useFileDropGuard();
  useWebLinks();
  useMouseNavigation();
  useWriteThenClose();
  useKeys();

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | null = null;
    useWorkspace.getState().go(place);
    void connect()
      .catch((err: unknown): Connection => ({ client: null, problem: String(err) }))
      .then(async (connection) => {
        if (cancelled) return;
        await useWorkspace.getState().connect(connection);
        if (cancelled || !connection.client) return;
        stop = startLive(connection.client);
        void usePlugins.getState().sync();
      });
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [connect, place]);

  const pane = focusedPane(layout);
  const tab = activeTab(pane);
  return (
    <div className="flex h-full flex-col">
      <main className="kasten-page-window relative flex min-h-0 min-w-0 flex-1 flex-col">
        {!ready ? (
          <p className="p-8 text-14 text-muted">Opening…</p>
        ) : problem ? (
          <p className="p-8 text-14 text-muted">{problem}</p>
        ) : (
          <PaneContext.Provider value={pane.id}>
            {cameFrom(tab) && (
              <span className="kasten-page-window-back">
                <IconButton icon="back" label="Back" onClick={() => stepBack()} />
              </span>
            )}
            <PaneBody key={tab.id} tab={tab} fadeOnMount={false} />
          </PaneContext.Provider>
        )}
      </main>
      {diagramsWork && (
        <Suspense fallback={null}>
          <DiagramHost />
        </Suspense>
      )}
      <SlideAsksHost />
      <Toasts />
      <AloudHost />
      <Announcer />
      <Tooltips />
    </div>
  );
}
