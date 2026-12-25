// The first script in an animation's frame. The app owns the clock here: `requestAnimationFrame`, timers,
// `performance.now`, `Date` and `Math.random` are replaced by ones that follow it, so a program can be stopped,
// stepped, drawn again at any moment, and gives the same picture each time. The ways out of the frame are taken
// away before any program runs, and work that never ends is ended here (`__loop`, which the app writes into
// every loop and every function of a program before it is sent).
(() => {
  "use strict";
  const A = {};
  // The library's own scripts find each other here; `runner.js` takes it away before a program comes.
  Object.defineProperty(window, "__anim", { value: A, configurable: true });

  const real = {
    now: performance.now.bind(performance),
    frame: window.requestAnimationFrame.bind(window),
    later: window.setTimeout.bind(window),
    post: window.parent.postMessage.bind(window.parent),
    listen: EventTarget.prototype.addEventListener,
    unlisten: EventTarget.prototype.removeEventListener,
    width: Object.getOwnPropertyDescriptor(window, "innerWidth").get.bind(window),
  };
  A.real = real;

  // The frame's policy allows no request, but no engine holds a peer connection to it, so these are gone from the program's world. The
  // world of a frame made inside this one is a new one: there the policy lets no script run at all (see `runner.js`). What reports on
  // the policy is gone too, because a report quotes it.
  const WAYS_OUT = ["ReportingObserver", "RTCPeerConnection", "webkitRTCPeerConnection", "RTCDataChannel", "WebSocket", "WebTransport", "EventSource", "fetch", "fetchLater", "WebSocketStream", "PaymentRequest", "PresentationRequest", "XMLHttpRequest", "Worker", "SharedWorker", "open", "alert", "confirm", "prompt", "print"];
  const put = (target, name, value) => {
    try {
      Object.defineProperty(target, name, { value, writable: true, configurable: true });
    } catch {
      // Left as it is: the frame's own policy still holds.
    }
  };
  for (const name of WAYS_OUT) put(window, name, undefined);
  put(Navigator.prototype, "sendBeacon", undefined);
  real.listen.call(window, "securitypolicyviolation", (e) => e.stopImmediatePropagation(), true);

  // --- Work that holds the frame ----------------------------------------------------------------------------------------
  // One piece of work is all that happens before the frame has air again: a drawn moment, a click, a chain of promises. It has a
  // second in all, however many loops and calls it is made of.
  const MOST = 1000;
  let open = false;
  let began = 0;
  let looked = 0;
  let most = MOST;
  let ended = null;
  // How many calls pass between two looks at the clock: more while they are quick, each one when they are slow.
  let calls = 0;
  let every = 1;
  const air = new MessageChannel();
  const breaths = [];
  air.port1.onmessage = () => {
    open = false;
    breaths.shift()?.();
  };
  /** Waits until the frame, and the window it may share its thread with, have had their turn. */
  A.breathe = () => new Promise((done) => {
    breaths.push(done);
    air.port2.postMessage(0);
  });
  /** A new piece of work begins and may take up to `ms`. */
  A.turn = (ms = MOST) => {
    began = looked = real.now();
    most = ms;
    ended = null;
    if (open) return;
    open = true;
    // With nobody waiting this only says that the work has ended.
    breaths.push(null);
    air.port2.postMessage(0);
  };
  const endless = (line, inCall) => {
    const error = new Error(`The program worked for more than a second without a break and was ended in this ${inCall ? "function. Check that it does not call itself without an end, or let it do less at a time" : "loop. Check that it comes to an end, or let it do less at a time"}.`);
    return Object.assign(error, { line });
  };
  Object.defineProperty(window, "__loop", {
    value: (line, inCall) => {
      if (!open) A.turn();
      if (!ended && ++calls >= every) {
        calls = 0;
        const now = real.now();
        every = now - looked > 20 ? 1 : now - looked > 2 ? Math.max(1, every >> 2) : Math.min(32, every * 2);
        looked = now;
        if (now - began > most) ended = endless(line, inCall);
      }
      // Thrown again by every loop and call of this piece of work, so a program that catches it still stops.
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

  /** Chance at a counted moment is the same whether it was played to or jumped to. */
  A.seedAt = (count) => A.reseed(20240607 + count * 7919);
  /** One sixtieth of a second for ordinary web code: due timers, then the frame's callbacks. */
  const tick = () => {
    clock.ms += TICK;
    A.seedAt(Math.round(clock.ms / TICK));
    if (!frames.length && !timers.some((t) => t.at <= clock.ms + 1e-6)) return;
    // What the code changes may set off a transition, from where one stands that is still on its way: so these are brought to this very
    // moment before it, and new ones are found right after, whether every moment is seen or a hundred are passed in a jump.
    holdStyles();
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
    holdStyles();
  };
  /** Brings ordinary web code to `ms` in equal ticks, so playing and jumping give the same picture; false when `until` came first. */
  A.runTo = (ms, until = Infinity) => {
    // Nobody waits for more than ten minutes of it: the rest is left out.
    clock.ms = Math.max(clock.ms, ms - 600_000);
    for (let left = Math.round((ms - clock.ms) / TICK); left > 0; left--) {
      if (real.now() > until) return false;
      tick();
    }
    holdStyles();
    return true;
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
