// A peek that becomes the full page, as one motion of the same page: the page
// opens in the tab at the place, with the caret and the undo it had in the
// peek, and glides from where the peek showed it to where it stands. One that
// moves between the side and the center comes from where it was, too.

import { flushSync } from "react-dom";

import { usePeek } from "../../features/peek/store";
import { carryPage } from "../../features/workspace/page/carry";
import { openKind } from "../../features/workspace/open-kind";
import { useWorkspace } from "../../features/workspace/store";
import { motionKind } from "../../lib/flip";
import { ROOM_MS, startEven } from "../../lib/room-glide";
import { focusIsLost } from "../../ui/place";
import { goToPage } from "../parts";
import { firstVisible } from "../visible-dom";

const HOW: KeyframeAnimationOptions = { duration: ROOM_MS, easing: "cubic-bezier(0.2, 0, 0, 1)" };
/** The peek stays until the full page is drawn, but no longer than this. */
const WAIT_MS = 600;

const FRAME = ".kasten-peek-side.is-beside, .kasten-peek-center";

/** Where a peek and the words in it are seen. */
interface Seen {
  frame: DOMRect;
  words: DOMRect;
}
const wordsIn = (el: Element) => (el.querySelector(".kasten-page-title") ?? el.querySelector(".kasten-page-heading") ?? el.querySelector(".kasten-peek-body") ?? el).getBoundingClientRect();

function seePeek(): Seen | null {
  const frame = document.querySelector<HTMLElement>(FRAME);
  if (!frame || motionKind() !== "slide" || typeof frame.animate !== "function") return null;
  return { frame: frame.getBoundingClientRect(), words: wordsIn(frame) };
}

/** `box`, which now holds the page, comes from where its words were seen. */
function comeFrom(seen: Seen, box: HTMLElement): void {
  // Any other way in is over: it was seen all the time.
  for (const other of box.getAnimations()) other.cancel();
  const now = wordsIn(box);
  startEven(box.animate([{ translate: `${seen.words.left - now.left}px ${seen.words.top - now.top}px` }, { translate: "0 0" }], HOW));
}

/** The frame of the peek grows to the pane as it fades. */
function growFrame(from: DOMRect, pane: Element): void {
  const to = pane.getBoundingClientRect();
  const frame = document.createElement("div");
  frame.className = "kasten-peek-frame";
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px` });
  document.body.append(frame);
  const grows = frame.animate(
    [
      { translate: `${from.left - to.left}px ${from.top - to.top}px`, scale: `${from.width / to.width} ${from.height / to.height}`, opacity: 1 },
      { translate: "0 0", scale: "1 1", opacity: 0 },
    ],
    HOW,
  );
  startEven(grows);
  grows.onfinish = grows.oncancel = () => frame.remove();
}

/** A center peek leaves only its dimming to fade out: the page itself goes on elsewhere. */
function hideCopy(): void {
  for (const copy of document.querySelectorAll<HTMLElement>("[data-ghost] .kasten-peek-center")) copy.style.visibility = "hidden";
}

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
  usePeek.setState({ growing: page });
  useWorkspace.getState().openPath(peek.path, "full");
  if (page) await drawn();
  const seen = page ? seePeek() : null;
  // Another page may be in the peek by now.
  if (usePeek.getState().peek?.path === peek.path) flushSync(() => usePeek.getState().close());
  if (!page) return;
  if (seen) hideCopy();
  const main = fullPage();
  const pane = main?.closest(".kasten-pane");
  if (seen && main && pane) {
    comeFrom(seen, main);
    growFrame(seen.frame, pane);
  }
  requestAnimationFrame(() => {
    if (focused) fullPage()?.querySelector<HTMLElement>(".ProseMirror")?.focus({ preventScroll: true });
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
  const seen = seePeek();
  flushSync(() => usePeek.getState().setMode(mode));
  const frame = document.querySelector<HTMLElement>(FRAME);
  if (!seen || !frame) return;
  hideCopy();
  comeFrom(seen, frame);
}
