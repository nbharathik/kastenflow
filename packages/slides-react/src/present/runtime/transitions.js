// How a slide arrives. reveal.js only cuts from one slide to the next, and this plays the transition over the cut: the slide that
// arrives says what both of them do. (With reveal.js's own transitions each slide leaves in the way it came, so in a deck of more than
// one kind the two part and the black behind them shows.) A morph is reveal.js's to pair and morph.js's to play. This file has no
// imports and touches nothing but the slides it is given, so the presentation in the app, the exported web page (which pastes it in)
// and the editor's preview run the same code. Only transform, opacity and clip-path move; with less movement asked for, every one of
// them is a cross-fade.

/** The kinds this file plays. */
export const KINDS = ["fade", "slide", "push", "wipe", "cover", "uncover", "zoom", "flip", "dissolve"];

/** The side a motion comes from, as a step of x and of y. */
const SIDES = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
const OPPOSITE = { left: "right", right: "left", up: "down", down: "up" };

/** Whether the person asked for less movement: the app's own motion setting (the page says `data-motion="off"`), or their system's. */
function calm() {
  try {
    if (typeof document !== "undefined" && document.documentElement.dataset.motion === "off") return true;
    return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** A slide that stays where it is while the other one moves. */
const HOLD = [{ opacity: 1 }, { opacity: 1 }];

/**
 * What each slide does. `enter` is the keyframes of the slide that arrives and `leave` of the one that goes (both always there, as a
 * hold when the slide only waits), and `top` says which of them is drawn over the other. `direction` is the side the arriving slide
 * comes from; going back along the deck turns it round. What the slide that goes does says its opacity each time: reveal.js takes a
 * slide that has passed out of sight with it.
 */
export function framesOf(kind, direction, back, less) {
  const hold = HOLD;
  // The old slide stays whole under the new one: if both faded, the black behind them would show through half-way.
  const fade = { enter: [{ opacity: 0 }, { opacity: 1 }], leave: hold, top: "enter", easing: "linear" };
  if (less && KINDS.includes(kind)) return fade;
  let side = SIDES[direction] ? direction : "right";
  if (back) side = OPPOSITE[side];
  const [x, y] = SIDES[side];
  const at = (n) => `${x * n}% ${y * n}%`;
  const rest = "0% 0%";
  switch (kind) {
    case "slide":
    case "push":
      return {
        enter: [{ translate: at(100) }, { translate: rest }],
        leave: [{ translate: rest, opacity: 1 }, { translate: at(-100), opacity: 1 }],
        top: "enter",
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
    case "cover":
      return { enter: [{ translate: at(100) }, { translate: rest }], leave: hold, top: "enter", easing: "cubic-bezier(0.2, 0, 0, 1)" };
    case "uncover":
      return { enter: hold, leave: [{ translate: rest, opacity: 1 }, { translate: at(100), opacity: 1 }], top: "leave", easing: "cubic-bezier(0.2, 0, 0, 1)" };
    case "wipe": {
      // The picture is uncovered from the side it comes from: the part that shows grows from that edge.
      const cut = x > 0 ? "inset(0 0 0 100%)" : x < 0 ? "inset(0 100% 0 0)" : y < 0 ? "inset(0 0 100% 0)" : "inset(100% 0 0 0)";
      return { enter: [{ clipPath: cut }, { clipPath: "inset(0 0 0 0)" }], leave: hold, top: "enter", easing: "ease-in-out" };
    }
    case "zoom":
      // The old slide grows past the edges and is covered, never faded: the black behind it would darken both.
      return {
        enter: [{ scale: "0.6", opacity: 0 }, { scale: "1", opacity: 1 }],
        leave: [{ scale: "1", opacity: 1 }, { scale: "1.25", opacity: 1 }],
        top: "enter",
        easing: "cubic-bezier(0.2, 0, 0, 1)",
      };
    case "flip": {
      // Half a turn: the old slide turns edge-on, then the new one turns out of it.
      const axis = x !== 0 ? "Y" : "X";
      const turn = (x !== 0 ? x : -y) * 90;
      return {
        enter: [
          { transform: `perspective(1600px) rotate${axis}(${turn}deg)`, opacity: 0, offset: 0 },
          { transform: `perspective(1600px) rotate${axis}(${turn}deg)`, opacity: 0, offset: 0.5 },
          { transform: `perspective(1600px) rotate${axis}(0deg)`, opacity: 1, offset: 1 },
        ],
        leave: [
          { transform: `perspective(1600px) rotate${axis}(0deg)`, opacity: 1, offset: 0 },
          { transform: `perspective(1600px) rotate${axis}(${-turn}deg)`, opacity: 0, offset: 0.5 },
          { transform: `perspective(1600px) rotate${axis}(${-turn}deg)`, opacity: 0, offset: 1 },
        ],
        top: "enter",
        easing: "ease-in-out",
      };
    }
    case "fade":
    case "dissolve":
      return fade;
    default:
      return null;
  }
}

/** The column of a slide that has backup slides, or is one: the section round them. Null for a slide that stands by itself. */
const columnOf = (node) => node?.parentElement?.closest("section") ?? null;

/** Starts a transition; `stop` takes it to its end at once. */
function start(entering, leaving, spec) {
  const started = [];
  const frames = framesOf(spec.kind, spec.direction ?? "right", spec.back === true, calm());
  const duration = (typeof spec.seconds === "number" && spec.seconds > 0 ? spec.seconds : 0) * 1000;
  if (!frames || duration === 0) return { started, stop() {} };
  const run = (node, keyframes) => {
    if (!node || typeof node.animate !== "function") return;
    try {
      started.push(node.animate(keyframes.map((frame) => ({ visibility: "visible", ...frame })), { duration, easing: frames.easing, fill: "backwards" }));
    } catch {
      // A slide the browser will not animate is just there.
    }
  };
  run(entering, frames.enter);
  run(leaving, frames.leave);
  // Between two columns it is the columns that lie over one another, and the one that goes is held on view as well.
  const [to, from] = [columnOf(entering), columnOf(leaving)];
  const apart = to !== from;
  if (apart) run(from, HOLD);
  if (started.length === 0) return { started, stop() {} };

  const layers = [(apart && to) || entering, (apart && from) || leaving];
  // The class shows a slide that reveal.js has put away for being far from the new one (present.css).
  const going = [leaving, apart ? from : null];
  layers.forEach((node, at) => node && (node.style.zIndex = (at === 0) === (frames.top === "enter") ? "2" : "1"));
  for (const node of going) node?.classList.add("ks-show-going");
  let over = false;
  const done = () => {
    if (over) return;
    over = true;
    for (const node of layers) if (node) node.style.zIndex = "";
    for (const node of going) node?.classList.remove("ks-show-going");
  };
  started[0].addEventListener?.("finish", done);
  started[0].addEventListener?.("cancel", done);
  return {
    started,
    stop() {
      for (const animation of started) animation.finish?.();
      done();
    },
  };
}

/**
 * Plays a transition between two slides (elements) once. Answers the animations started, so the caller can stop them. The slide
 * that goes is held on view while it does (reveal.js has already hidden it), and the one drawn over the other is raised for the
 * time it takes.
 *
 * @param {Element | null} entering the slide that arrives
 * @param {Element | null} leaving the slide that goes, if there is one on view
 * @param {{ kind: string, direction?: string | null, seconds: number, back?: boolean }} spec
 */
export function playTransition(entering, leaving, spec) {
  return start(entering, leaving, spec).started;
}

/** What a section says about how it arrives (the page and the app write these attributes the same way). */
export function specOf(section) {
  const kind = section.getAttribute("data-ks-fx");
  if (!kind || !KINDS.includes(kind)) return null;
  const seconds = Number.parseFloat(section.getAttribute("data-ks-seconds") ?? "");
  return { kind, direction: section.getAttribute("data-ks-dir"), seconds: Number.isFinite(seconds) ? seconds : 0.4 };
}

/** Whether reveal.js morphs between two slides: its Auto-Animate takes two that carry the same id (morph.js moves their elements). */
const morphs = (a, b) => a.hasAttribute("data-auto-animate") && b.hasAttribute("data-auto-animate") && a.getAttribute("data-auto-animate-id") === b.getAttribute("data-auto-animate-id");

/**
 * The listener of reveal.js's "slidechanged": plays the arriving slide's transition. It remembers where the person was, to turn the
 * motion round when they go back; one that is still playing when they go on is over at once.
 */
export function transitionListener() {
  let last = null;
  let stop = null;
  return function listen(event) {
    const here = [event.indexh ?? 0, event.indexv ?? 0];
    const was = last;
    last = here;
    stop?.();
    stop = null;
    const to = event.currentSlide;
    const from = event.previousSlide;
    // In the overview every slide has its place, and moving there is not arriving.
    if (!to || !from || to === from || morphs(from, to) || to.closest(".reveal.overview")) return [];
    const spec = specOf(to);
    if (!spec) return [];
    const back = was !== null && (here[0] < was[0] || (here[0] === was[0] && here[1] < was[1]));
    // The backup slides are under their slide: a plain slide comes up from there.
    const under = was !== null && here[0] === was[0] && spec.kind === "slide" ? { direction: "down" } : null;
    const playing = start(to, from, { ...spec, ...under, back });
    stop = playing.stop;
    return playing.started;
  };
}
