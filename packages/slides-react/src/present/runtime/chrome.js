// What a presentation has besides its slides: the keys, the laser pointer, the box that takes a slide number,
// and the list of keys. It is written against reveal.js and the DOM alone, without
// imports, so the presentation in the app and the exported web page (which pastes it in) behave alike.

/**
 * The keys of a presentation, as the list in the show says them: the keys, and what they do. The editor's keyboard shortcuts and its
 * "Presenting" card read this same list, so the show and the help for it cannot differ.
 */
export const SHOW_KEYS = [
  ["→  Space", "Next step, then the next slide"],
  ["←  Shift Space", "Back a step, then the slide before"],
  ["↓  ↑", "Into and out of the backup slides"],
  ["O", "Overview of all the slides"],
  ["1 2 … Enter", "Go to a slide by its number"],
  ["B", "Black screen"],
  ["W", "White screen"],
  ["L", "Laser pointer"],
  ["F", "Full screen"],
  ["?", "This list"],
];

/** The keys the show adds when it can draw on the slide (the app's show; the exported page cannot). */
export const INK_KEYS = [
  ["P", "Pen"],
  ["H", "Highlighter"],
  ["E", "Clear the ink on this slide"],
];

/** The keys the show adds when the presenter's view can be opened, and when the show can be left. */
export const PRESENTER_KEY = ["S", "Presenter view"];
export const LEAVE_KEY = ["Esc", "Close what is open, then leave"];

/** The keys of the presenter's own window, which times the talk. */
export const TIMER_KEYS = [
  ["T", "Pause or start the timer"],
  ["R", "Start the timer again"],
];

// How near the bottom edge the mouse must come to bring up the toolbar: 96 pixels, or 8% of the screen's height where that is
// more (on a screen 2160 pixels high the toolbar is drawn larger, and the way to it is longer).
const EDGE = 96;
const EDGE_SHARE = 0.08;

const DIGITS =[48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 96, 97, 98, 99, 100, 101, 102, 103, 104, 105];

function make(doc, tag, className, text) {
  const node = doc.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * Gives a running reveal.js the presentation's keys and tools.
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
 * @param {{ keys?: [number[], (event: KeyboardEvent) => void][], tools?: [string, string, string, string, () => void][], escape?: () => boolean }} [options.extras] more keys and toolbar buttons (the app's pen and highlighter); `escape` returns true when it used the Esc
 * @param {boolean} [options.zoomPictures] a click on a picture shows it large; on when left out
 * @returns {{ destroy(): void, laser(on?: boolean): boolean, white(on?: boolean): boolean, hints(on?: boolean): boolean, setPressed(id: string, on: boolean): void }}
 */
export function attachChrome(reveal, host, options = {}) {
  const doc = host.ownerDocument;
  const win = doc.defaultView;
  const bound = [];
  let laserOn = false;
  let typed = "";
  let typedTimer = 0;
  let hintsBox = null;
  let screenMenu = null;
  let laserButton = null;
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

  const bind = (codes, run) => {
    for (const code of codes) {
      reveal.addKeyBinding(code, run);
      bound.push(code);
    }
  };

  // The laser pointer: a red dot at the pointer, and no other pointer.
  const move = (event) => {
    dot.hidden = false;
    dot.style.transform = `translate(${event.clientX}px, ${event.clientY}px)`;
  };
  const laser = (on = !laserOn) => {
    laserOn = on;
    (host.parentElement ?? host).classList.toggle("ks-show-laser-on", on);
    dot.hidden = true;
    laserButton?.setAttribute("aria-pressed", String(on));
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
    told(image.closest("[data-el]")?.getAttribute("data-el") ?? null);
  };
  const pictures = options.zoomPictures === false ? null : reveal.getSlidesElement?.();
  pictures?.addEventListener("click", zoom);
  pictures?.classList.add("ks-show-zoomable");
  // Moving on puts the picture away.
  const MOVED = ["slidechanged", "fragmentshown", "fragmenthidden", "overviewshown", "paused"];
  for (const type of MOVED) reveal.on?.(type, closeZoom);

  // One screen at a time: the white one goes when the black one comes, and the black one when the white one comes.
  const white = (on = whiteBox.hidden) => {
    if (on) closeZoom();
    whiteBox.hidden = !on;
    if (on && reveal.isPaused?.()) reveal.togglePause();
    toolbar?.querySelector('[data-tool="white"]')?.setAttribute("aria-pressed", String(on));
    return on;
  };
  const dropWhite = () => void white(false);
  reveal.on?.("paused", dropWhite);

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
  const go = () => {
    const target = options.locate?.(Number(typed));
    clearTyped();
    if (target) {
      if (reveal.isOverview()) reveal.toggleOverview(false);
      reveal.slide(target[0], target[1]);
    }
  };

  // The list of keys.
  const hints = (on = hintsBox === null) => {
    if (on && hintsBox === null) {
      const rows = [...SHOW_KEYS, ...(extras.keys ? INK_KEYS : []), ...(options.onPresenter ? [PRESENTER_KEY] : []), ...(options.onExit ? [LEAVE_KEY] : [])];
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

  const advance = (event) => {
    if (reveal.isOverview()) reveal.toggleOverview(false);
    if (event.shiftKey) reveal.left();
    else reveal.right();
  };

  bind([32], advance);
  // A clicker's page keys and N and P mean the next slide and the last: never into the backup slides.
  const nextSlide = () => reveal.right();
  const prevSlide = () => reveal.left();
  bind([34, 78], nextSlide);
  // P is the pen where the show can draw; it goes back a slide where it cannot (the exported page).
  const taken = new Set((extras.keys ?? []).flatMap(([codes]) => codes));
  bind(taken.has(80) ? [33] : [33, 80], prevSlide);
  for (const [codes, run] of extras.keys ?? []) bind(codes, run);
  bind([87], () => white());
  bind([40], (event) => {
    if (reveal.hasVerticalSlides()) reveal.down({ skipFragments: !event.altKey });
    else reveal.next({ skipFragments: event.altKey });
  });
  bind([38], (event) => {
    if (reveal.hasVerticalSlides()) reveal.up({ skipFragments: !event.altKey });
    else reveal.prev({ skipFragments: event.altKey });
  });
  bind([76], () => laser());
  bind([70], fill);
  // F5 starts a show elsewhere; inside one it must not reload the page the show is in.
  bind([116], () => {});
  bind([83], () => options.onPresenter?.());
  // "/" alone is a clicker's black-screen button; with Shift it is "?".
  bind([63, 191], (event) => (event.keyCode === 191 && !event.shiftKey ? reveal.togglePause() : hints()));
  bind(DIGITS, (event) => type(String(event.keyCode >= 96 ? event.keyCode - 96 : event.keyCode - 48)));
  bind([13], () => {
    if (typed !== "") go();
    else if (reveal.isOverview()) reveal.toggleOverview(false);
  });
  bind([27], () => {
    if (screenMenu !== null) closeScreenMenu();
    else if (zoomed !== null) closeZoom();
    else if (!whiteBox.hidden) white(false);
    else if (extras.escape?.()) return;
    else if (hintsBox !== null) hints(false);
    else if (typed !== "") clearTyped();
    else if (reveal.isOverview()) reveal.toggleOverview(false);
    else options.onExit?.();
  });

  // The arrows show while the pointer moves, and go when it rests.
  const stage = host.parentElement;
  let restTimer = 0;
  let wokeAt = 0;
  const wake = (event) => {
    // A pointer moves many times a frame; the timer is set again a few times a second, not for each step.
    const now = win.performance.now();
    // The toolbar is for a mouse, and comes up only when it nears the bottom edge: a finger or a clicker's keys never bring it up,
    // and a mouse over the slide leaves the slide bare.
    const atEdge = Boolean(toolbar) && event.pointerType !== "touch" && event.clientY >= win.innerHeight - Math.max(EDGE, win.innerHeight * EDGE_SHARE);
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

  // The toolbar: the mouse's way to the keys. Each button runs what its key runs.
  const closeScreenMenu = () => {
    screenMenu?.remove();
    screenMenu = null;
    toolbar?.removeAttribute("data-open");
  };
  // A press anywhere but in the toolbar puts the menu away.
  const outside = (event) => {
    if (screenMenu !== null && !toolbar?.contains(event.target)) closeScreenMenu();
  };
  const openScreenMenu = async () => {
    if (screenMenu !== null) return closeScreenMenu();
    const screens = options.screens;
    if (!screens || !toolbar) return;
    const shown = await Promise.resolve(screens.list()).catch(() => []);
    if (screenMenu !== null || !toolbar) return;
    screenMenu = make(doc, "div", "ks-show-menu");
    screenMenu.setAttribute("role", "menu");
    screenMenu.setAttribute("aria-label", "Screen to show on");
    const item = (text, run, checked) => {
      const row = make(doc, "button", "ks-show-menu-item", text);
      row.type = "button";
      row.tabIndex = -1;
      row.setAttribute("role", checked === undefined ? "menuitem" : "menuitemradio");
      if (checked !== undefined) row.setAttribute("aria-checked", String(checked));
      row.addEventListener("mousedown", (e) => e.preventDefault());
      row.addEventListener("click", (e) => {
        e.stopPropagation();
        closeScreenMenu();
        run();
      });
      screenMenu.append(row);
    };
    if (shown.length < 2) screenMenu.append(make(doc, "p", "ks-show-menu-note", "There is only one screen."));
    else {
      item("Swap screens", () => screens.swap());
      shown.forEach((s, i) => item(`${i + 1}. ${s.label}${s.primary ? " (main)" : ""}`, () => screens.moveTo(s.label), Boolean(s.current)));
      if (screens.identify) item("Identify screens", () => screens.identify());
    }
    toolbar.setAttribute("data-open", "");
    toolbar.append(screenMenu);
  };
  const tools = [
    ["previous", "‹", "Previous slide", "←", prevSlide],
    ["next", "›", "Next slide", "→", nextSlide],
    ["overview", "▦", "Overview of all the slides", "O", () => reveal.toggleOverview()],
    ["laser", "●", "Laser pointer", "L", () => laser()],
    ...(extras.tools ?? []),
    ["black", "■", "Black screen", "B", () => reveal.togglePause()],
    ["white", "□", "White screen", "W", () => white()],
    ...(options.onPresenter ? [["presenter", "▤", "Presenter view", "S", () => options.onPresenter()]] : []),
    ...(options.screens ? [["screen", "⇄", "Screen to show on", "", openScreenMenu]] : []),
    ["fullscreen", "⛶", "Full screen", "F", fill],
    ["keys", "?", "All keys", "?", () => hints()],
    ...(options.onExit ? [["end", "✕", "End the show", "Esc", () => options.onExit()]] : []),
  ];
  if (options.toolbar) {
    toolbar = make(doc, "div", "ks-show-toolbar");
    toolbar.setAttribute("role", "toolbar");
    toolbar.setAttribute("aria-label", "Slide show tools");
    for (const [id, glyph, label, key, run] of tools) {
      const button = make(doc, "button", "ks-show-tool", glyph);
      button.type = "button";
      // Keys already do all of this; a focused button would also act on Space and Enter, which belong to the show.
      button.tabIndex = -1;
      button.dataset.tool = id;
      button.setAttribute("aria-label", label);
      button.title = key ? `${label} (${key})` : label;
      button.addEventListener("mousedown", (e) => e.preventDefault());
      button.addEventListener("click", (e) => {
        e.stopPropagation();
        run();
      });
      if (id === "laser") {
        laserButton = button;
        button.setAttribute("aria-pressed", String(laserOn));
      }
      toolbar.append(button);
    }
    host.append(toolbar);
    win.addEventListener("pointerdown", outside, true);
  }

  return {
    laser,
    white,
    hints,
    fullscreen: fill,
    setPressed: (id, on) => void toolbar?.querySelector(`[data-tool="${id}"]`)?.setAttribute("aria-pressed", String(on)),
    destroy() {
      reveal.off?.("paused", dropWhite);
      for (const type of MOVED) reveal.off?.(type, closeZoom);
      pictures?.removeEventListener("click", zoom);
      pictures?.classList.remove("ks-show-zoomable");
      closeZoom();
      whiteBox.remove();
      for (const code of bound) reveal.removeKeyBinding(code);
      win.removeEventListener("pointermove", move);
      win.removeEventListener("pointermove", wake);
      win.clearTimeout(restTimer);
      win.clearTimeout(typedTimer);
      hintsBox?.remove();
      win.removeEventListener("pointerdown", outside, true);
      // A screen list still on its way must not land on a toolbar that is gone: openScreenMenu looks at `toolbar` when it arrives.
      screenMenu = null;
      toolbar?.remove();
      toolbar = null;
      stage?.classList.remove("is-pointing");
      dot.remove();
      jumpBox.remove();
      (host.parentElement ?? host).classList.remove("ks-show-laser-on");
    },
  };
}
