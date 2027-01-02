// A peek that becomes the full page, or moves between the side and the
// center: the same page goes on there, with the caret and the undo it had, and
// takes its new place in one picture.

import { flushSync } from "react-dom";

import { usePeek } from "../../features/peek/store";
import { carryPage } from "../../features/workspace/page/carry";
import { openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { focusIsLost } from "../../ui/place";
import { goToPage } from "../parts";
import { firstVisible } from "../visible-dom";

/** The peek stays until the full page is drawn, but no longer than this. */
const WAIT_MS = 600;

/** The text of a page that is open in a pane, once it is drawn there. */
const textOf = (path: string) => firstVisible<HTMLElement>(`.kasten-pane .kasten-page[data-page="${CSS.escape(path)}"] .ProseMirror`);

/** Settles as the page's text comes, before the window is painted with it. */
function drawn(path: string): Promise<void> {
  return new Promise((done) => {
    const watch = new MutationObserver(() => textOf(path) && end());
    const timer = setTimeout(() => end(), WAIT_MS);
    function end(): void {
      clearTimeout(timer);
      watch.disconnect();
      done();
    }
    if (textOf(path)) end();
    else watch.observe(document.querySelector(".kasten-panes") ?? document.body, { childList: true, subtree: true });
  });
}

/** A center peek leaves only its dimming to fade out: the page itself goes on elsewhere. Its copy comes a moment after it went (lib/presence.ts). */
const hideCopy = () =>
  queueMicrotask(() => {
    for (const copy of document.querySelectorAll<HTMLElement>("[data-ghost] .kasten-peek-center")) copy.style.visibility = "hidden";
  });

/** Opens the peek's page in full. What could not be saved keeps the peek open, and has said so. */
export async function growPeek(): Promise<void> {
  const { peek, growing } = usePeek.getState();
  if (!peek || growing) return;
  const page = openKind(peek.path) === "page";
  let focused = false;
  if (page) {
    try {
      focused = (await carryPage(peek.path))?.focused === true;
    } catch (err) {
      return useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    }
    // Closed or gone on meanwhile: that is the newer wish.
    if (usePeek.getState().peek !== peek) return;
  }
  usePeek.setState({ growing: page });
  useWorkspace.getState().openPath(peek.path, "full");
  if (page) await drawn(peek.path);
  // Another page may be in the peek by now.
  if (usePeek.getState().peek?.path === peek.path) flushSync(() => usePeek.getState().close());
  if (!page) return;
  hideCopy();
  requestAnimationFrame(() => {
    if (focused) textOf(peek.path)?.focus({ preventScroll: true });
    // Its bar had the keys, and is gone.
    if (focusIsLost()) goToPage(false);
  });
}

/** Moves the peek to the side or the center: the same page goes on there. */
export async function movePeek(mode: "side" | "center"): Promise<void> {
  const { peek } = usePeek.getState();
  if (!peek || peek.mode === mode) return;
  if (openKind(peek.path) === "page") {
    try {
      await carryPage(peek.path);
    } catch (err) {
      return useWorkspace.getState().toast(err instanceof Error ? err.message : String(err), "failed");
    }
  }
  if (usePeek.getState().peek !== peek) return;
  flushSync(() => usePeek.getState().setMode(mode));
  hideCopy();
}
