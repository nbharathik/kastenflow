// The first script in an animation's frame. The app owns the clock here: `requestAnimationFrame`, timers,
// `performance.now`, `Date` and `Math.random` are replaced by ones that follow it, so a program can be stopped,
// stepped, drawn again at any moment, and gives the same picture each time. The ways out of the frame are taken
// away before any program runs, and a loop that never ends is ended here (`__loop`, which the app writes into
// every loop of a program before it is sent).
(() => {
  "use strict";
  const A = {};
  Object.defineProperty(window, "__anim", { value: A });

  const real = {
    now: performance.now.bind(performance),
    frame: window.requestAnimationFrame.bind(window),
    later: window.setTimeout.bind(window),
    post: window.parent.postMessage.bind(window.parent),
    listen: EventTarget.prototype.addEventListener,
    unlisten: EventTarget.prototype.removeEventListener,
  };
  A.real = real;

  // The frame's policy allows no request, but not every engine holds a peer connection to it, so these are gone as well.
  const WAYS_OUT = ["RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebSocket", "WebTransport", "EventSource", "fetch", "XMLHttpRequest", "Worker", "SharedWorker", "open", "alert", "confirm", "prompt", "print"];
  const put = (target, name, value) => {
    try {
      Object.defineProperty(target, name, { value, writable: true, configurable: true });
    } catch {
      // Left as it is: the frame's own policy still holds.
    }
  };
  for (const name of WAYS_OUT) put(window, name, undefined);
  put(Navigator.prototype, "sendBeacon", undefined);

  // --- A loop that holds the frame -------------------------------------------------------------------------------------
  let began = real.now();
  let most = 1000;
  let calls = 0;
  let ended = null;
  /** A new turn of work begins: a loop in it may take up to `ms`. */
  A.turn = (ms = 1000) => {
    began = real.now();
    most = ms;
    ended = null;
  };
  Object.defineProperty(window, "__loop", {
    value: (line) => {
      if (!ended && (++calls & 15) === 0 && real.now() - began > most) {
        ended = new Error("This loop ran for more than a second and was ended. Check that it comes to an end.");
        ended.line = line;
      }
      // Thrown again for every loop of this turn, so a program that catches it still stops.
      if (ended) throw ended;
    },
  });

  // --- The clock -------------------------------------------------------------------------------------------------------
  const TICK = 1000 / 60;
  const EPOCH = new Date(2025, 0, 1, 10, 10, 0).getTime();
  const clock = { ms: 0, web: false };
  A.clock = clock;
  let timers = [];
  let frames = [];
  let nextId = 1;
  let heard = [];
  let seed = 0;
  /** Whether what runs now is the program, and not the library. */
  A.theirs = false;

  A.reseed = (value) => {
    seed = value >>> 0;
  };
  Math.random = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  put(performance, "now", () => clock.ms);
  const RealDate = Date;
  class AppDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(EPOCH + clock.ms);
      else super(...args);
    }
    static now() {
      return EPOCH + clock.ms;
    }
  }
  window.Date = AppDate;

  const timer = (every) => (run, wait, ...args) => {
    clock.web = true;
    const id = nextId++;
    const ms = Math.max(every ? 4 : 0, Number(wait) || 0);
    timers.push({ id, at: clock.ms + ms, every: every ? ms : 0, run: () => (typeof run === "function" ? run(...args) : undefined) });
    return id;
  };
  const forget = (id) => {
    timers = timers.filter((t) => t.id !== id);
    frames = frames.filter((f) => f.id !== id);
  };
  window.setTimeout = timer(false);
  window.setInterval = timer(true);
  window.clearTimeout = window.clearInterval = window.cancelAnimationFrame = forget;
  window.requestAnimationFrame = (run) => {
    clock.web = true;
    const id = nextId++;
    frames.push({ id, run });
    return id;
  };

  // Style sheets' animations and transitions, and `element.animate()`: held by the app's clock like everything else.
  const seen = new WeakMap();
  const holdStyles = () => {
    if (!document.getAnimations) return;
    for (const animation of document.getAnimations()) {
      if (!seen.has(animation)) {
        seen.set(animation, clock.ms);
        clock.web = true;
      }
      try {
        animation.pause();
        animation.currentTime = clock.ms - seen.get(animation);
      } catch {
        // An animation with no length has no time to set.
      }
    }
  };
  A.holdStyles = holdStyles;

  /** One sixtieth of a second for ordinary web code: due timers, then the frame's callbacks. */
  const tick = () => {
    clock.ms += TICK;
    for (let guard = 0; guard < 1000; guard++) {
      const due = timers.filter((t) => t.at <= clock.ms + 1e-6).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      if (due.every) due.at += due.every;
      else timers = timers.filter((t) => t !== due);
      due.run();
    }
    const now = frames;
    frames = [];
    for (const frame of now) frame.run(clock.ms);
  };
  /** Brings ordinary web code to `ms` in equal ticks, so playing and jumping give the same picture. */
  A.runTo = (ms) => {
    const ticks = Math.min(60 * 600, Math.round((ms - clock.ms) / TICK));
    for (let i = 0; i < ticks; i++) {
      A.turn();
      tick();
    }
    holdStyles();
    return ticks;
  };

  // What a program listens to on the window and the document is let go when it is built again.
  for (const target of [window, document]) {
    const put2 = (type, run, options) => {
      if (A.theirs) heard.push([target, type, run, options]);
      return real.listen.call(target, type, run, options);
    };
    Object.defineProperty(target, "addEventListener", { value: put2 });
  }

  /** Forgets everything a program started. */
  A.forget = () => {
    for (const [target, type, run, options] of heard) real.unlisten.call(target, type, run, options);
    heard = [];
    timers = [];
    frames = [];
    clock.ms = 0;
    clock.web = false;
    A.reseed(20240607);
  };
  A.forget();
})();
