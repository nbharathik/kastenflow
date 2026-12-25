// A peek that becomes the full page, as one motion of the same page: the page
// opens in the tab at the place, with the caret and the undo it had in the
// peek, and glides from where the peek showed it to where it stands.

import { usePeek } from "../../features/peek/store";
import { carryPage } from "../../features/workspace/page/carry";
import { openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { exitMs } from "../../lib/presence";
import { focusIsLost } from "../../ui/place";
import { goToPage } from "../parts";
import { firstVisible } from "../visible-dom";

const GLIDE_MS = 200;
/** The peek stays until the full page is drawn, but no longer than this. */
const WAIT_MS = 600;

const COLUMN = ".kasten-page-heading";
const fullPage = () => firstVisible<HTMLElement>(".kasten-pane.is-focused .kasten-page-main, .kasten-pane .kasten-page-main");

/** Waits until the text of the full page is there. */
function drawn(): Promise<void> {
  const until = performance.now() + WAIT_MS;
  return new Promise((done) => {
    const look = () => (fullPage()?.querySelector(".ProseMirror") || performance.now() > until ? done() : void setTimeout(look, 16));
    look();
  });
}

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
  const from = document.querySelector(`.kasten-peek-body ${COLUMN}`)?.getBoundingClientRect().left;
  usePeek.setState({ growing: page });
  useWorkspace.getState().openPath(peek.path, "full");
  if (page) await drawn();
  // Another page may be in the peek by now.
  if (usePeek.getState().peek?.path === peek.path) usePeek.getState().close();
  if (!page) return;
  requestAnimationFrame(() => {
    const main = fullPage();
    if (focused) main?.querySelector<HTMLElement>(".ProseMirror")?.focus({ preventScroll: true });
    // Its bar had the keys, and is gone.
    if (focusIsLost()) goToPage(false);
    const to = main?.querySelector(COLUMN)?.getBoundingClientRect().left;
    const ms = exitMs(GLIDE_MS);
    if (!main || from === undefined || to === undefined || ms < GLIDE_MS || typeof main.animate !== "function") return;
    main.animate([{ transform: `translateX(${from - to}px)` }, { transform: "none" }], { duration: ms, easing: getComputedStyle(main).getPropertyValue("--ease-standard") || "ease-out" });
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
  usePeek.getState().setMode(mode);
}
