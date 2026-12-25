// The living animations of the exported web page. The page draws a slide once for each of its steps, and a frame that is moved loads
// again, so the frames stand over those pictures, one for each animation (html-living.tsx makes their places). What an animation shows at
// each step of its slide is in the page's data; this only follows it. The still in the slide stays until its frame is ready, and comes
// back when the program fails. The page pastes this file in only when the deck has an animation that lives.

/** So many frames are kept; those of the slides left longest ago go first, and are made again when their slide comes back. */
const MOST = 8;
/** How many messages a second a frame may send before it is taken away. */
const FLOOD = 500;
/** The next slide's frames are made when this one has arrived, not while it moves. */
const AHEAD_MS = 700;

const JOB = '<script id="job" type="application/json">';

/** Whether two steps of a slide show the same of an animation. */
const alike = (a, b) => a.show === b.show && a.last === b.last;

/**
 * What an animation does when its slide comes to a step: "play" from the beginning of what the step shows, "end" to stand at its end,
 * "resume" to go on where it was, or null to go on as it is.
 *
 * @param {{ show: string | number, last?: boolean } | null} before what it showed last, or null when it showed nothing yet
 * @param {{ show: string | number, last?: boolean }} now what it shows at the step
 * @param {{ arrived: boolean, step: number, from: number }} move whether the slide has just come, the step it is at and the one before
 */
export function moveOf(before, now, { arrived, step, from }) {
  if (before && alike(before, now)) return arrived ? "resume" : null;
  return (arrived ? step === 0 : step > from) ? "play" : "end";
}

/** The page of one frame: the runner's text, which the page holds once, with a word of its own for its scripts and with its work. */
export function frameText(animations, job) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const nonce = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  const work = { ...job, load: { ...job.load, fonts: job.load.fonts.map((at) => animations.fonts[at]) } };
  // The word goes in before the program does, so that a program cannot have it written into itself.
  return animations.runner.replaceAll("{nonce}", nonce).replace(JOB, () => JOB + JSON.stringify(work).replaceAll("<", "\\u003c"));
}

const calm = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Follows a started or starting reveal.js with the page's animations.
 *
 * @param {object} reveal
 * @param {{ slides: object[], animations: { runner: string, fonts: object[], jobs: object[] } }} data the page's data
 * @param {(event: KeyboardEvent) => boolean} isAgain whether a key asks for the animations of the slide once more
 */
export function followAnimations(reveal, data, isAgain) {
  /** The frames, by the place each stands in; the slide shown last is at the end. */
  const frames = new Map();
  const failed = new WeakSet();
  let current = null;
  let step = 0;
  let ahead = 0;

  const sectionOf = (slide) => reveal.getSlidesElement().querySelector(`section[data-slide="${CSS.escape(slide.id)}"]`);
  const placeOf = (section, item) => section?.querySelector(`:scope > .ks-show-animations [data-ks-animation="${CSS.escape(item.id)}"]`);
  const tell = (one, message) => one.frame.contentWindow?.postMessage(message, "*");
  /** Sends a frame to a moment. Whether it plays is known from here on: its own word comes later, and the slide may be gone by then. */
  const send = (one, message) => {
    one.now.playing = message.play;
    tell(one, { type: "go", ...message });
  };

  /** Hides the still under a frame that lives (a frame is see-through), or shows it again. */
  const still = (one, shown) => {
    for (const picture of one.section.querySelectorAll(`:scope > .ks-show-layer [data-el="${CSS.escape(one.item.id)}"] .ks-image`)) picture.style.visibility = shown ? "" : "hidden";
    one.place.toggleAttribute("data-live", !shown);
  };

  const close = (one) => {
    still(one, true);
    one.frame.remove();
    frames.delete(one.place);
  };
  const fail = (one) => {
    failed.add(one.place);
    close(one);
  };

  /** How sharp a frame draws: the dots of the screen for each of the animation's own. A page of its own keeps its size and is scaled. */
  const fit = (one) => {
    const { width, height } = one.job.load;
    const wide = one.place.offsetWidth || width;
    if (one.web) Object.assign(one.frame.style, { width: `${width}px`, height: `${height}px`, transform: `scale(${wide / width})` });
    const sharp = Math.min(4, Math.max(0.5, (wide / width) * (reveal.getScale() || 1) * (devicePixelRatio || 1)));
    tell(one, { type: "sharp", sharp });
  };

  /** The last step that comes without another click after this one. */
  const endOf = (one, at) => {
    let end = Math.min(at, one.steps.length - 1);
    while (end < one.steps.length - 1 && one.steps[end].auto) end++;
    return end;
  };

  /** Brings a frame to what its step shows. */
  const show = (one, how) => {
    if (!one.ready) {
      one.how = how;
      return;
    }
    const { show: what, last } = one.shows;
    if (what === "waits") {
      send(one, { step: 0, time: 0, play: false });
      return;
    }
    const through = what === "through";
    // It begins again by itself only when no click of the slide is still to come for it.
    const loops = one.item.loop && (through || last === true);
    tell(one, { type: "hold", hold: !through && !loops });
    tell(one, { type: "loop", loop: loops });
    const quiet = calm();
    if (how === "play" && !quiet) {
      // What swings goes on swinging from one step into the next.
      const { step: at, time, carried } = one.now;
      const on = one.endless && !through && what === at + 1 ? carried + Math.max(0, time - one.steps[at].seconds) : 0;
      send(one, { step: through ? 0 : what, time: 0, carried: on, play: true });
    } else {
      const end = through ? one.steps.length - 1 : endOf(one, what);
      send(one, { step: end, time: 0, end: true, play: !quiet && (one.endless || one.steps[end]?.loop === true) });
    }
  };

  const rest = (one) => {
    if (one.rests) return;
    one.rests = true;
    one.went = one.now.playing;
    if (one.ready) tell(one, { type: "pause" });
  };
  const wake = (one) => {
    if (!one.rests) return;
    one.rests = false;
    if (one.went && one.ready && !calm()) tell(one, { type: "play" });
  };

  /** The frame of an animation, made when there is none; null when it failed before. */
  const frameOf = (slide, item) => {
    const section = sectionOf(slide);
    const place = placeOf(section, item);
    if (!place || failed.has(place)) return null;
    let one = frames.get(place);
    if (!one) {
      const job = data.animations.jobs[item.job];
      const frame = document.createElement("iframe");
      // The seal: it may run its script and nothing else. Never add to this list.
      frame.setAttribute("sandbox", "allow-scripts");
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.setAttribute("allow", "");
      frame.className = "ks-show-live-frame";
      frame.title = item.title;
      frame.tabIndex = -1;
      place.style.setProperty("--ka-ratio", String(job.load.width / job.load.height));
      one = { slide, item, section, place, job, frame, ready: false, web: false, endless: false, steps: [], now: { step: 0, time: 0, carried: 0, playing: false }, shows: null, how: null, rests: false, went: false, left: 1, count: 0, since: 0 };
      let loads = 0;
      const made = one;
      // Loaded once more means that the program led its frame somewhere else.
      frame.addEventListener("load", () => ++loads > 1 && fail(made));
      frame.srcdoc = frameText(data.animations, job);
      place.append(frame);
    }
    // The one asked for last is the last to go.
    frames.delete(place);
    frames.set(place, one);
    return one;
  };

  const trim = (next) => {
    for (const one of [...frames.values()]) {
      if (frames.size <= MOST) return;
      if (one.slide !== current && one.slide !== next) close(one);
    }
  };

  const follow = () => {
    const section = reveal.getCurrentSlide();
    const slide = data.slides.find((entry) => entry.id === section?.getAttribute("data-slide"));
    if (!slide) return;
    const from = step;
    const arrived = slide !== current;
    current = slide;
    step = section.querySelectorAll(":scope > .fragment.visible").length;
    for (const one of frames.values()) if (one.slide !== slide) rest(one);
    for (const item of slide.animations ?? []) {
      const now = item.steps[Math.min(step, item.steps.length - 1)];
      const holder = placeOf(section, item)?.closest(".ks-show-animation-box");
      if (holder) {
        holder.style.opacity = String(now.opacity);
        holder.style.visibility = now.opacity > 0 ? "" : "hidden";
      }
      const one = frameOf(slide, item);
      if (!one) continue;
      const how = moveOf(one.shows, now, { arrived, step, from });
      one.shows = now;
      if (how === "resume") wake(one);
      else if (how) {
        one.rests = false;
        show(one, how);
      }
    }
    if (!arrived) return;
    clearTimeout(ahead);
    ahead = setTimeout(() => {
      const next = data.slides.slice(data.slides.indexOf(slide) + 1).find((entry) => !entry.backup);
      for (const item of next?.animations ?? []) frameOf(next, item);
      trim(next);
    }, AHEAD_MS);
  };

  const number = (value) => (typeof value === "number" && Number.isFinite(value) ? value : 0);
  const hears = {
    built(one, said) {
      if (one.ready || !Array.isArray(said.steps) || said.steps.length === 0) return;
      one.steps = said.steps.slice(0, 60).map((s) => ({ seconds: number(s?.seconds), auto: s?.auto === true, loop: s?.loop === true }));
      one.endless = said.endless === true;
      one.web = said.web === true;
      one.ready = true;
      // The Tab key goes in only where there is something to use.
      if (one.web || (Array.isArray(said.controls) && said.controls.length > 0)) one.frame.tabIndex = 0;
      fit(one);
      if (one.how) {
        // It says first how it was built, and then that it is where it was sent.
        one.left = 2;
        show(one, one.how);
        if (one.rests) {
          one.went = true;
          tell(one, { type: "pause" });
        }
      }
    },
    state(one, said) {
      const at = Math.max(0, Math.min(one.steps.length - 1, Math.floor(number(said.step))));
      one.now = { step: at, time: number(said.time), carried: number(said.carried), playing: said.playing === true };
      if (one.ready && one.left > 0 && --one.left === 0) still(one, false);
    },
    error: fail,
    // Only from a frame that really has the keyboard, and never a chord: a program cannot press the deck's keys by itself.
    key(one, said) {
      if (typeof said.key !== "string" || said.key.length > 12 || document.activeElement !== one.frame) return;
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: said.key, shiftKey: said.shift === true, bubbles: true, cancelable: true }));
    },
    // The keyboard goes back to the deck after a click, unless a field inside is being typed in.
    focus(one, said) {
      if (said.typing === true || document.activeElement !== one.frame) return;
      one.frame.blur();
      window.focus();
    },
  };
  addEventListener("message", (event) => {
    for (const one of frames.values()) {
      if (event.source === null || event.source !== one.frame.contentWindow) continue;
      const now = performance.now();
      if (now - one.since > 1000) Object.assign(one, { since: now, count: 0 });
      if (++one.count > FLOOD) fail(one);
      else if (event.data && typeof event.data.type === "string" && Object.hasOwn(hears, event.data.type)) hears[event.data.type](one, event.data);
      return;
    }
  });

  /** The animations of the slide on view play their step again, with everything people moved put back. */
  const again = () => {
    for (const one of frames.values()) {
      if (one.slide !== current || !one.ready || !one.shows) continue;
      tell(one, { type: "again" });
      show(one, "play");
    }
  };
  document.addEventListener("keydown", (event) => {
    if (event.repeat || event.defaultPrevented || !isAgain(event)) return;
    event.preventDefault();
    again();
  });

  for (const type of ["ready", "slidechanged", "fragmentshown", "fragmenthidden", "sync"]) reveal.on(type, follow);
  // Nothing goes on under a black screen.
  reveal.on("paused", () => frames.forEach((one) => one.slide === current && rest(one)));
  reveal.on("resumed", () => frames.forEach((one) => one.slide === current && wake(one)));
  reveal.on("resize", () => frames.forEach((one) => one.ready && fit(one)));
}
