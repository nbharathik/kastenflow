// What a presentation has besides its slides: what its keys do, the laser pointer, the black and the white screen, the box that takes a
// slide number, and the list of keys. It is written against reveal.js and the DOM alone, with the table of keys beside it (keys.js), so
// the presentation in the app and the exported web page (which pastes both in) behave alike.

import { make, typingIn } from "./dom.js";
import { INK_KEYS, LEAVE_KEY, PRESENTER_KEY, SHOW_KEYS, actionOf, isMove, showsAgain } from "./keys.js";
import { attachToolbar } from "./toolbar.js";

// How near the bottom edge the mouse must come to bring up the toolbar: 96 pixels, or 8% of the screen's height where that is
// more (on a screen 2160 pixels high the toolbar is drawn larger, and the way to it is longer).
const EDGE = 96;
const EDGE_SHARE = 0.08;

/**
 * Gives a running reveal.js the presentation's keys and tools. reveal.js's own keys are to be off (config.js): it goes by the place of
 * a key and not by its character, and drops every key but its own while the screen is black.
 *
 * @param {object} reveal a started reveal.js
 * @param {HTMLElement} host an empty element inside the deck's window to put the tools in
 * @param {object} [options]
 * @param {(number: number) => [number, number] | null} [options.locate] the column and row of a slide by its number, from 1
 * @param {() => void} [options.onExit] what Esc does when nothing else is open; without it Esc leaves nothing
 * @param {() => void} [options.onPresenter] what S does
 * @param {() => void} [options.fullscreen] what F does; the page's full screen when left out
 * @param {HTMLElement} [options.fullscreenTarget] what F fills when it is the page's own full screen
 * @param {boolean} [options.toolbar] show the mouse toolbar at the bottom left while the pointer moves; off when left out (the exported page has none)
 * @param {{ list(): Promise<{label: string, primary?: boolean, current?: boolean}[]>, swap(): void, moveTo(label: string): void, identify?(): void }} [options.screens] the displays the show may be on; the toolbar offers a menu of them
 * @param {{ keys?: Record<string, () => void>, tools?: [string, string, string, string, () => void][], escape?: () => boolean, takes?: (action: string) => boolean }} [options.extras] what more keys do, by their action, and more toolbar buttons (the app's pen and highlighter); `escape` returns true when it used the Esc, and `takes` when a key was only for something that lies over the show
 * @param {() => void} [options.onEnd] called when the talk is asked to go on past its last step; without it nothing happens there
 * @param {() => boolean} [options.toolbarAnywhere] the toolbar comes with the pointer wherever it is, and not only near the bottom edge
 * @param {(id: string) => SVGElement | null} [options.icon] the drawing of a toolbar button, in place of its sign
 * @param {boolean} [options.zoomPictures] a click on a picture shows it large; on when left out
 * @param {(on: boolean) => void} [options.onWhite] called when the white screen comes and when it goes
 * @returns {{ destroy(): void, laser(on?: boolean): boolean, white(on?: boolean): boolean, uncover(): boolean, hints(on?: boolean): boolean, fullscreen(): void, setPressed(id: string, on: boolean): void }}
 */
export function attachChrome(reveal, host, options = {}) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  let laserOn = false;
  let typed = "";
  let typedTimer = 0;
  let hintsBox = null;
  let toolbar = null;

  const dot = make(doc, "div", "ks-show-laser");
  dot.hidden = true;
  const jumpBox = make(doc, "div", "ks-show-jump");
  jumpBox.setAttribute("role", "status");
  jumpBox.hidden = true;
  // The white screen: the black one's twin, for a slide that is to be talked over with the lights up.
  const whiteBox = make(doc, "div", "ks-show-white");
  whiteBox.hidden = true;
  host.append(dot, jumpBox, whiteBox);
  const extras = options.extras ?? {};
  // P is the pen where the show can draw; it goes back a slide where it cannot (the exported page).
  const pen = Boolean(extras.keys?.pen);

  // The laser pointer: a red dot at the pointer, and no other pointer.
  const move = (event) => {
    dot.hidden = false;
    dot.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
  };
  const laser = (on = !laserOn) => {
    laserOn = on;
    (host.parentElement ?? host).classList.toggle("ks-show-laser-on", on);
    dot.hidden = true;
    toolbar?.press("laser", on);
    if (on) win.addEventListener("pointermove", move);
    else win.removeEventListener("pointermove", move);
    return laserOn;
  };

  // A picture of the slide shown large. It keeps the slide's crop: what was cut away stays out of sight.
  // Opening and closing are told to the page (`ks-show-zoom`, with the picture's element id or null), so the presenter's view can follow.
  let zoomed = null;
  const told = (id) => host.dispatchEvent(new CustomEvent("ks-show-zoom", { detail: id, bubbles: true }));
  const closeZoom = () => {
    if (!zoomed) return;
    zoomed.remove();
    zoomed = null;
    told(null);
  };
  const zoom = (event) => {
    const image = event.target?.closest?.("img.ks-image-pic");
    // A linked picture follows its link; in the overview a click picks the slide.
    if (!image || reveal.isOverview() || image.closest("[data-href], [data-link], a[href]")) return;
    closeZoom();
    const frame = image.closest(".ks-image") ?? image;
    const { offsetWidth: w, offsetHeight: h } = frame;
    const box = make(doc, "div", "ks-show-lightbox-box");
    if (w > 0 && h > 0) {
      box.style.width = `min(94vw, ${(94 * w) / h}vh)`;
      box.style.aspectRatio = `${w} / ${h}`;
    }
    box.append(image.cloneNode());
    zoomed = make(doc, "div", "ks-show-lightbox");
    zoomed.setAttribute("role", "dialog");
    zoomed.setAttribute("aria-label", image.alt || "Picture");
    zoomed.append(box);
    zoomed.addEventListener("click", (e) => {
      e.stopPropagation();
      closeZoom();
    });
    host.append(zoomed);
    const id = image.closest("[data-el]")?.getAttribute("data-el") ?? null;
    // Left on it for a presenter's window that comes while the picture is up.
    if (id !== null) zoomed.dataset.picture = id;
    told(id);
  };
  const pictures = options.zoomPictures === false ? null : reveal.getSlidesElement?.();
  pictures?.addEventListener("click", zoom);
  pictures?.classList.add("ks-show-zoomable");
  // Moving on puts the picture away.
  const MOVED = ["slidechanged", "fragmentshown", "fragmenthidden", "overviewshown", "paused"];
  for (const type of MOVED) reveal.on?.(type, closeZoom);

  // One screen at a time: the white one goes when the black one comes, and the black one when the white one comes. Nothing moves on by
  // itself under either (reveal.js holds a talk that does while its black screen is up; here it is held for the white one).
  let heldBack = false;
  const blank = () => Boolean(reveal.isPaused?.()) || !whiteBox.hidden;
  // Nobody hears a video they cannot see: it waits while the screen is empty and goes on with the slide.
  const waiting = new Set();
  const hush = (empty) => {
    if (empty) {
      for (const video of reveal.getSlidesElement?.()?.querySelectorAll("video") ?? []) {
        if (video.paused) continue;
        waiting.add(video);
        video.pause();
      }
      return;
    }
    for (const video of waiting) if (video.isConnected && video.closest("section.present")) void video.play()?.catch?.(() => {});
    waiting.clear();
  };
  // The tools stay in reach over the empty screen, and the presenter's pointer does not show on it (present.css).
  const covered = () => {
    host.classList.toggle("is-blank", blank());
    toolbar?.press("black", Boolean(reveal.isPaused?.()));
    toolbar?.press("white", !whiteBox.hidden);
    hush(blank());
  };
  const white = (on = whiteBox.hidden) => {
    if (on === !whiteBox.hidden) return on;
    if (on) closeZoom();
    whiteBox.hidden = !on;
    // Said before the black screen goes, so that nobody is told of a slide that is not to be seen.
    options.onWhite?.(on);
    if (on && reveal.isPaused?.()) reveal.togglePause(false);
    if (on && reveal.isAutoSliding?.()) {
      heldBack = true;
      reveal.toggleAutoSlide(false);
    } else if (!on && heldBack) {
      heldBack = false;
      reveal.toggleAutoSlide(true);
    }
    covered();
    return on;
  };
  /** Brings the slide back from under a black or a white screen; says whether one was up. */
  const uncover = () => {
    if (!blank()) return false;
    if (!whiteBox.hidden) white(false);
    else reveal.togglePause(false);
    return true;
  };
  const dropWhite = () => void white(false);
  reveal.on?.("paused", dropWhite);
  reveal.on?.("paused", covered);
  reveal.on?.("resumed", covered);
  // A click on the empty screen brings the slide back, and is not also a click on what is under it (reveal.js does this for the black
  // one). A swipe does not move the slides under it.
  whiteBox.addEventListener("click", (event) => {
    event.stopPropagation();
    white(false);
  });
  reveal.getRevealElement?.()?.querySelector(".pause-overlay")?.setAttribute("data-prevent-swipe", "");

  // A slide number typed on the keys, gone to with Enter.
  const clearTyped = () => {
    typed = "";
    jumpBox.hidden = true;
    win.clearTimeout(typedTimer);
  };
  const type = (digit) => {
    typed = (typed + digit).slice(0, 4);
    jumpBox.textContent = `Go to slide ${typed}  ↵`;
    jumpBox.hidden = false;
    win.clearTimeout(typedTimer);
    typedTimer = win.setTimeout(clearTyped, 4000);
  };
  // A slide asked for by its number is shown, as it begins, also from under a black or a white screen.
  const go = () => {
    const target = options.locate?.(Number(typed));
    clearTyped();
    if (target) {
      if (reveal.isOverview()) reveal.toggleOverview(false);
      reveal.slide(target[0], target[1], -1);
      uncover();
    }
  };

  // The list of keys.
  const hints = (on = hintsBox === null) => {
    if (on && hintsBox === null) {
      const rows = [...SHOW_KEYS, ...(extras.keys ? INK_KEYS : []), ...(extras.rows ?? []), ...(options.onPresenter ? [PRESENTER_KEY] : []), ...(options.onExit ? [LEAVE_KEY] : [])];
      hintsBox = make(doc, "div", "ks-show-hints");
      hintsBox.setAttribute("role", "dialog");
      hintsBox.setAttribute("aria-label", "Keyboard shortcuts");
      hintsBox.append(make(doc, "h2", "ks-show-hints-title", "Keys"));
      const list = make(doc, "dl", "ks-show-hints-list");
      for (const [keys, what] of rows) list.append(make(doc, "dt", "ks-show-hints-keys", keys), make(doc, "dd", "ks-show-hints-what", what));
      hintsBox.append(list);
      hintsBox.addEventListener("click", () => hints(false));
      host.append(hintsBox);
    } else if (!on && hintsBox !== null) {
      hintsBox.remove();
      hintsBox = null;
    }
    return hintsBox !== null;
  };

  const fill = () => {
    if (options.fullscreen) return options.fullscreen();
    if (doc.fullscreenElement) void doc.exitFullscreen?.();
    else void (options.fullscreenTarget ?? doc.documentElement).requestFullscreen?.().catch(() => {});
  };

  const leave = () => {
    if (toolbar?.closeMenu()) return;
    if (zoomed !== null) closeZoom();
    else if (extras.escape?.()) return;
    else if (hintsBox !== null) hints(false);
    else if (typed !== "") clearTyped();
    else if (reveal.isOverview()) reveal.toggleOverview(false);
    else options.onExit?.();
  };

  // What each key does. Next and back never go into the backup slides: those are down and up, which go past the steps of a slide (and
  // step like next and back in a deck that has none).
  const last = () => Math.max((reveal.getHorizontalSlides?.() ?? []).length - 1, 0);
  /** The last step of the last slide is up, and the talk does not go round. */
  const atEnd = () => !reveal.isOverview() && !reveal.getConfig?.().loop && reveal.getIndices().h >= last() && !reveal.availableFragments().next;
  const run = {
    next(event) {
      // In the overview the space bar takes the slide it is on, and goes on from it.
      if (event?.key === " " && reveal.isOverview()) reveal.toggleOverview(false);
      if (options.onEnd && atEnd()) return options.onEnd();
      reveal.right({ skipFragments: Boolean(event?.altKey) });
    },
    back(event) {
      if (event?.key === " " && reveal.isOverview()) reveal.toggleOverview(false);
      reveal.left({ skipFragments: Boolean(event?.altKey) });
    },
    down(event) {
      if (reveal.hasVerticalSlides()) reveal.down({ skipFragments: !event.altKey });
      else reveal.next({ skipFragments: event.altKey });
    },
    up(event) {
      if (reveal.hasVerticalSlides()) reveal.up({ skipFragments: !event.altKey });
      else reveal.prev({ skipFragments: event.altKey });
    },
    first: () => reveal.slide(0, 0, -1),
    last: () => reveal.slide(last(), 0, -1),
    go() {
      if (typed !== "") go();
      else if (reveal.isOverview()) reveal.toggleOverview(false);
    },
    overview: () => reveal.toggleOverview(),
    black: () => reveal.togglePause(),
    white: () => white(),
    laser: () => laser(),
    fullscreen: fill,
    keys: () => hints(),
    presenter: () => options.onPresenter?.(),
    leave,
    ...extras.keys,
  };

  const taken = (event) => {
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  // While a black or a white screen is up, a key that would move the talk, or leave it, brings the slide back and does nothing else that
  // time: the room looks at an empty screen, and nobody can see what would move under it. So is the key held down until it is let go.
  // Heard before anything that is open under the screen (a panel, a link that has the focus).
  let woke = "";
  const onKeyFirst = (event) => {
    const place = event.code || event.key;
    if (!(event.repeat && place === woke)) {
      woke = "";
      const action = actionOf(event, pen);
      if (!blank() || !showsAgain(action) || (action === "go" && typed !== "")) return;
      uncover();
      woke = place;
    }
    taken(event);
  };
  win.addEventListener("keydown", onKeyFirst, true);

  const onKey = (event) => {
    const action = actionOf(event, pen);
    if (action === "reload") {
      // A key that loads the page again would end the show. The exported page keeps the browser's own, but for F5, which starts a show elsewhere.
      if (event.key === "F5" || options.onExit) event.preventDefault();
      return;
    }
    if (action === null || typingIn(doc.activeElement)) return;
    const figure = /^[0-9]$/.test(action);
    if (!figure && action !== "auto" && !run[action]) return;
    event.preventDefault();
    // A key takes the talk in hand: it stops moving on by itself until A starts that again.
    const moving = Boolean(reveal.isAutoSliding?.());
    reveal.toggleAutoSlide?.(action === "auto" && !moving);
    // A key held down goes on through the slides; it does not flick a screen on and off, or close one thing after another.
    if (event.repeat && !isMove(action)) return;
    if (extras.takes?.(action)) return;
    if (figure) type(action);
    else run[action]?.(event);
  };
  doc.addEventListener("keydown", onKey);

  // The arrows show while the pointer moves, and go when it rests.
  const stage = host.parentElement;
  let restTimer = 0;
  let wokeAt = 0;
  const wake = (event) => {
    // A pointer moves many times a frame; the timer is set again a few times a second, not for each step.
    const now = win.performance.now();
    // The toolbar is for a mouse, and comes up only when it nears the bottom edge: a finger or a clicker's keys never bring it up,
    // and a mouse over the slide leaves the slide bare.
    const near = event.clientY >= win.innerHeight - Math.max(EDGE, win.innerHeight * EDGE_SHARE);
    const atEdge = Boolean(toolbar) && event.pointerType !== "touch" && (near || Boolean(!laserOn && options.toolbarAnywhere?.()));
    const pointing = stage?.classList.contains("is-pointing");
    // A move inside the throttle still counts when it reaches the edge: a smooth glide down must bring the toolbar up.
    if (now - wokeAt < 200 && stage?.classList.contains("is-active") && !(atEdge && !pointing)) return;
    wokeAt = now;
    stage?.classList.add("is-active");
    if (atEdge) stage?.classList.add("is-pointing");
    win.clearTimeout(restTimer);
    restTimer = win.setTimeout(() => stage?.classList.remove("is-active", "is-pointing"), 2500);
  };
  win.addEventListener("pointermove", wake);
  // A tap at the bottom edge brings the toolbar up where there is no mouse.
  const tap = (event) => {
    if (!toolbar || event.pointerType !== "touch" || event.clientY < win.innerHeight - Math.max(EDGE, win.innerHeight * EDGE_SHARE)) return;
    stage?.classList.add("is-active", "is-pointing");
    win.clearTimeout(restTimer);
    restTimer = win.setTimeout(() => stage?.classList.remove("is-active", "is-pointing"), 5000);
  };
  win.addEventListener("pointerdown", tap);

  // The buttons of the toolbar. Those that move the talk bring the slide back first, as their keys do.
  const shown = (action) => () => {
    if (!uncover() && !extras.takes?.(action)) run[action]();
  };
  if (options.toolbar) {
    toolbar = attachToolbar(
      host,
      [
        ["previous", "‹", "Previous slide", "←", shown("back")],
        ["next", "›", "Next slide", "→", shown("next")],
        ["overview", "▦", "All slides", "G", shown("overview")],
        ["laser", "●", "Laser pointer", "L", run.laser],
        ...(extras.tools ?? []),
        ["black", "■", "Black screen", "B", run.black],
        ["white", "□", "White screen", "W", run.white],
        ...(options.onPresenter ? [["presenter", "▤", "Presenter view", "S", run.presenter]] : []),
        ...(options.screens ? [["screen", "⇄", "Screen to show on", ""]] : []),
        ["fullscreen", "⛶", "Full screen", "F", fill],
        ["keys", "?", "All keys", "?", run.keys],
        ...(options.onExit ? [["end", "✕", "End the show", "Esc", () => options.onExit()]] : []),
      ],
      options.screens,
      options.icon,
    );
    toolbar.press("laser", laserOn);
    covered();
  }

  return {
    laser,
    white,
    uncover,
    hints,
    fullscreen: fill,
    setPressed: (id, on) => toolbar?.press(id, on),
    destroy() {
      reveal.off?.("paused", dropWhite);
      reveal.off?.("paused", covered);
      reveal.off?.("resumed", covered);
      win.removeEventListener("keydown", onKeyFirst, true);
      doc.removeEventListener("keydown", onKey);
      host.classList.remove("is-blank");
      for (const type of MOVED) reveal.off?.(type, closeZoom);
      pictures?.removeEventListener("click", zoom);
      pictures?.classList.remove("ks-show-zoomable");
      closeZoom();
      whiteBox.remove();
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointermove", wake);
      win.removeEventListener("pointerdown", tap);
      win.clearTimeout(restTimer);
      win.clearTimeout(typedTimer);
      hintsBox?.remove();
      toolbar?.destroy();
      toolbar = null;
      stage?.classList.remove("is-pointing");
      dot.remove();
      jumpBox.remove();
      (host.parentElement ?? host).classList.remove("ks-show-laser-on");
    },
  };
}
