// The last script in an animation's frame: it says it is ready, takes a program from the window that made the frame, builds it, and
// plays, stops and draws moments as it is told. A moment is a step and the seconds in it; `carried` is how long the clock has run on
// while a step waited, so what swings goes on swinging. Every message is checked, on this side and on the other.
(() => {
  "use strict";
  const A = window.__anim;
  const { real } = A;
  const post = (message) => real.post(message, "*");
  A.tell = post;

  // --- Words and faults -------------------------------------------------------------------------------------------------------------------------
  const logs = [];
  for (const name of ["log", "info", "warn", "error", "debug"]) {
    console[name] = (...parts) => {
      if (logs.length >= 50) return;
      logs.push(parts.map((p) => {
        if (typeof p === "string") return p;
        try {
          return JSON.stringify(p) ?? String(p);
        } catch {
          return String(p);
        }
      }).join(" ").slice(0, 300));
    };
  }
  let job = null;
  let failed = false;
  /** The fault in words a writer can act on. */
  const words = (error) => {
    const said = (error?.message ?? String(error)).replace(/^Failed to execute '\w+' on '\w+': /, "");
    const missing = /^(?:Can't find variable: )?([A-Za-z_$][\w$]*) is not defined$/.exec(said)?.[1] ?? /^Can't find variable: ([\w$]+)$/.exec(said)?.[1];
    if (missing) {
      const near = A.nearest(missing, A.names());
      return `There is no “${missing}” here.${near ? ` Did you mean “${near}”?` : ""}`;
    }
    const early = /access '([\w$]+)' before initialization|access uninitialized variable\.?|Cannot access uninitialized/.exec(said);
    if (early) return `“${early[1] ?? "This name"}” is used before it has a value.${A.names().includes(early[1]) ? ` It is also a function of the library: give your own value another name, such as “${early[1]}1”.` : ""}`;
    const call = /^([\w$.]+) is not a function/.exec(said)?.[1];
    if (call?.includes(".")) return `${said}. A thing has: to, moveTo, moveBy, place, point, add, toFront, toBack, hide, show.`;
    return `${error?.name && error.name !== "Error" ? `${error.name}: ` : ""}${said}`;
  };
  A.fail = (error, line) => {
    if (failed) return;
    failed = true;
    playing = false;
    const at = line ?? error?.line ?? A.lineIn(error?.stack);
    post({ type: "error", message: words(error).slice(0, 600), line: at > 0 ? at : null });
  };
  real.listen.call(window, "error", (e) => {
    e.preventDefault();
    if (!job) return;
    if (!e.error && /^Script error/.test(e.message)) return;
    if (/ResizeObserver/.test(e.message)) return;
    A.fail(e.error ?? new Error(e.message), e.error?.line ?? A.lineIn(e.error?.stack) ?? e.lineno - A.OFFSET);
  });
  real.listen.call(window, "unhandledrejection", (e) => {
    e.preventDefault();
    if (job) A.fail(e.reason);
  });

  // --- The moment --------------------------------------------------------------------------------------------------------------------------------------
  let moment = { step: 0, time: 0, carried: 0 };
  let playing = false;
  let hold = true;
  let steps = [];
  let built = null;
  let resting = 0;
  let soiled = false;
  const last = () => steps.length - 1;
  const clockOf = (m) => steps[m.step].at + m.time + m.carried;
  const storyOf = (m) => steps[m.step].at + Math.min(m.time, steps[m.step].seconds);

  const draw = () => {
    if (failed || !built) return;
    A.turn();
    try {
      A.drawAt(storyOf(moment), clockOf(moment), moment.step);
    } catch (error) {
      A.fail(error);
    }
    if (A.texWanted.size) wantTex();
  };
  A.redraw = () => {
    if (!playing) draw();
    state();
  };
  let told = 0;
  const state = (often) => {
    if (often && real.now() - told < 30) return;
    told = real.now();
    post({ type: "state", step: moment.step, time: moment.time, carried: moment.carried, playing, resting: moment.time >= steps[moment.step].seconds, cost: A.cost ?? 0 });
  };

  /** Builds the program from the start: nothing of the last time is left. */
  const build = () => {
    A.clear(job.width, job.height);
    A.offer();
    built = null;
    A.mode = "build";
    A.turn(2000);
    A.theirs = true;
    const program = window.__animation;
    try {
      const result = program();
      // An own page may also be handed back as text.
      if (typeof result === "string" && /<\w/.test(result)) A.stage.insertAdjacentHTML("beforeend", result);
    } catch (error) {
      A.theirs = false;
      return A.fail(error);
    }
    A.theirs = false;
    // `stage.innerHTML = ...` also takes the library's own layer away: it comes back on top.
    if (!A.root.isConnected) A.stage.appendChild(A.root);
    if (A.stage.innerHTML.length > 4e6 || A.things.length > 20000) return A.fail(new Error("The picture has too many parts. Keep it to a few hundred things."));
    A.webNow = A.clock.web || A.hasPage() || (document.getAnimations?.().length ?? 0) > 0;
    if (A.webNow) {
      A.holdStyles();
      A.endless = true;
    }
    A.joinStart();
    const { story } = A;
    const end = Math.max(story.end, story.cursor);
    // What goes on by itself and has no story has the length the file gives, or eight seconds: a film has to end.
    const whole = end > 0 ? end : A.endless ? job.seconds || 8 : 0;
    steps = story.steps.map((s, i) => ({ ...s, seconds: Math.max(0, (story.steps[i + 1]?.at ?? Math.max(whole, s.at)) - s.at) }));
    built = true;
    soiled = false;
  };

  const go = (to) => {
    const step = Math.min(last(), Math.max(0, Math.floor(to.step) || 0));
    const next = { step, time: Math.max(0, Number(to.time) || 0), carried: Math.max(0, Number(to.carried) || 0) };
    if (to.end) next.time = steps[step].seconds;
    const back = clockOf(next) < A.now.L - 1e-6;
    // An own page can only go forward; and what a click set off is not part of the story: both begin again.
    if ((back && A.webNow) || (soiled && !to.keep)) again(back || soiled ? A.log.filter((e) => e.kind === "set") : []);
    moment = next;
    resting = 0;
    draw();
  };
  const again = (events) => {
    build();
    if (failed) return;
    for (const event of events) A.act(event, true);
    soiled = false;
  };
  const act = A.act;
  A.act = (event, quiet) => {
    if (event.kind !== "set") soiled = true;
    act(event, quiet);
  };

  let before = 0;
  const frame = () => {
    if (!playing || failed) return;
    const now = real.now();
    const passed = Math.min(0.1, (now - before) / 1000);
    before = now;
    const here = steps[moment.step];
    moment.time += passed;
    if (moment.time >= here.seconds) {
      const over = moment.time - here.seconds;
      const isLast = moment.step === last();
      if (here.loop && here.seconds > 0) {
        moment.time = over % here.seconds;
        moment.carried += here.seconds;
      } else if (!isLast && (here.auto || steps[moment.step + 1].at === undefined || (!hold && over >= 0.45))) {
        moment = { step: moment.step + 1, time: 0, carried: moment.carried + (A.endless ? over : 0) };
      } else if (isLast && job.loop && here.at + here.seconds > 0) {
        resting += passed;
        if (resting > 1.2 || (A.endless && !A.story.end)) go({ step: 0, time: 0 });
      } else if (!A.endless && (hold || isLast)) {
        moment.time = here.seconds;
        playing = false;
      }
    }
    draw();
    state(playing);
    if (playing) real.frame(frame);
  };
  const play = () => {
    if (playing || failed || !built) return;
    const here = steps[moment.step];
    // At the end of a step, playing goes on with the next; at the very end, it begins again.
    if (moment.time >= here.seconds && !A.endless) go(moment.step < last() ? { step: moment.step + 1, time: 0, carried: moment.carried, keep: true } : { step: 0, time: 0 });
    playing = true;
    before = real.now();
    real.frame(frame);
    state();
  };

  // --- Formulas ----------------------------------------------------------------------------------------------------------------------------------------------
  let rounds = 0;
  /** Questions that wait until the formulas are there. */
  const waiting = [];
  let texDue = false;
  const wantTex = () => {
    const wanted = [...A.texWanted].filter((t) => !A.tex.has(t)).slice(0, 200);
    A.texWanted.clear();
    if (!wanted.length || ++rounds > 200) return false;
    post({ type: "tex", wanted });
    texDue = true;
    return true;
  };
  const keepTex = (found) => {
    for (const tex in found) {
      const f = found[tex];
      A.tex.set(tex, f && Array.isArray(f.parts) ? f : null);
      if (!f) A.warn(`This formula cannot be read: ${tex.slice(0, 80)}`, null);
    }
  };

  const start = (first) => {
    build();
    if (failed) return;
    if (first && wantTex()) return;
    ready();
  };
  const ready = () => {
    const events = job.events ?? [];
    job.events = null;
    moment = { step: 0, time: 0, carried: 0 };
    draw();
    for (const event of events) A.act(event, true);
    if (job.at) go(job.at);
    if (failed) return;
    post({
      type: "built",
      steps: steps.map(({ name, seconds, loop, auto, notes }) => ({ name: name.slice(0, 120), seconds, loop, auto, notes: notes.slice(0, 4000) })),
      endless: A.endless,
      web: A.webNow,
      controls: [...A.targets.values()].slice(0, 50).map(({ name, kind }) => ({ name: name.slice(0, 80), kind })),
      warnings: A.warnings.slice(0, 40),
      logs: logs.slice(),
    });
    if (job.play) play();
    else state();
  };

  const load = async (data) => {
    job = data;
    A.sharp = data.sharp || 1;
    A.OFFSET = 2;
    A.newTheme(data.theme);
    A.inputs = data.inputs ?? {};
    hold = data.hold !== false;
    keepTex(data.tex ?? {});
    A.warnings = [];
    try {
      const faces = (data.fonts ?? []).map((f) => new FontFace(f.family, f.data, { weight: f.weight, style: f.style ?? "normal", unicodeRange: f.range ?? "U+0-10FFFF" }));
      const loaded = await Promise.race([Promise.allSettled(faces.map((f) => f.load())), new Promise((done) => real.later(done, 3000))]);
      for (const face of loaded ?? []) if (face.status === "fulfilled") document.fonts.add(face.value);
    } catch {
      // The system's own font stands in.
    }
    A.forgetWidths();
    A.clear(job.width, job.height);
    A.offer();
    const script = document.createElement("script");
    script.dataset.own = "";
    script.textContent = `"use strict";\nfunction __animation() {\n${data.code}\n}\n//# sourceURL=animation.js`;
    document.head.appendChild(script);
    script.remove();
    // A fault in the writing has been told by the error event.
    if (failed) return;
    if (typeof window.__animation !== "function") return A.fail(new Error("The code could not be read."));
    start(true);
  };

  /** What the app asks to know, at the moment it names or at this one. */
  const answer = (data) => {
    if (data.step !== undefined) {
      playing = false;
      go(data);
    }
    if (failed) return;
    if (texDue) return void waiting.push(data);
    const out = { type: "answer", id: data.id, step: moment.step, time: moment.time };
    try {
      if (data.want.includes("still")) Object.assign(out, A.still());
      if (data.want.includes("report")) out.report = A.report();
      if (data.want.includes("mark")) out.mark = A.mark();
      if (data.want.includes("again")) {
        // The same moment, reached from the very beginning in one jump.
        again([]);
        go(data);
        out.again = A.mark();
      }
    } catch (error) {
      return A.fail(error);
    }
    if (data.want.includes("state")) out.events = A.log.slice();
    post(out);
  };

  const does = {
    load: (data) => job === null && void load(data),
    tex: (data) => {
      keepTex(data.found ?? {});
      texDue = false;
      if (!built || steps.length === 0) return;
      const at = moment;
      const { log } = A;
      const early = job.events !== null;
      if (early) return start(rounds < 6);
      again(log);
      moment = at;
      draw();
      if (!texDue) for (const question of waiting.splice(0)) answer(question);
    },
    play,
    pause: () => {
      playing = false;
      state();
    },
    go: (data) => {
      const was = playing;
      playing = false;
      go(data);
      if (data.play ?? was) {
        playing = true;
        before = real.now();
        real.frame(frame);
      }
      state();
    },
    again: () => {
      playing = false;
      again([]);
      go({ step: 0, time: 0 });
      play();
    },
    hold: (data) => {
      hold = data.hold !== false;
    },
    loop: (data) => {
      job.loop = data.loop === true;
    },
    sharp: (data) => {
      A.sharp = Math.min(8, Math.max(0.25, Number(data.sharp) || 1));
      if (A.webNow) for (const canvas of document.querySelectorAll("canvas")) if (canvas.__sharp) canvas.width = canvas.width;
      if (!playing) draw();
    },
    event: (data) => {
      if (typeof data.event?.on === "string") A.act(data.event, true);
    },
    pointer: (data) => {
      const target = document.elementFromPoint(data.x, data.y) ?? document.body;
      const made = { bubbles: true, cancelable: true, clientX: data.x, clientY: data.y, button: 0, buttons: data.down ? 1 : 0 };
      A.echo = true;
      target.dispatchEvent(new PointerEvent(data.kind, { ...made, pointerId: 1, isPrimary: true }));
      const mouse = { pointerdown: "mousedown", pointermove: "mousemove", pointerup: "mouseup" }[data.kind];
      if (mouse) target.dispatchEvent(new MouseEvent(mouse, made));
      if (data.kind === "pointerup") target.dispatchEvent(new MouseEvent("click", made));
      A.echo = false;
    },
    ask: answer,
  };
  real.listen.call(window, "message", (e) => {
    // Only the window that holds this frame may tell it what to do.
    if (e.source !== window.parent || !e.data || typeof e.data.type !== "string" || !Object.hasOwn(does, e.data.type)) return;
    if (!job && e.data.type !== "load") return;
    if (failed && e.data.type !== "load") return;
    if (!built && !["load", "tex"].includes(e.data.type)) return;
    does[e.data.type](e.data);
  });

  // --- The keyboard is the show's ------------------------------------------------------------------------------------------------------------------------------------
  const typing = () => {
    const at = document.activeElement;
    return Boolean(at && (at.isContentEditable || at.nodeName === "TEXTAREA" || at.nodeName === "SELECT" || (at.nodeName === "INPUT" && !/^(?:button|checkbox|radio|range|submit|reset|color)$/.test(at.type))));
  };
  const KEYS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", "Escape", " ", "Enter", "b", "B", ".", "w", "W", "f", "F", "n", "N", "p", "P"]);
  real.listen.call(window, "keydown", (e) => {
    if (e.taken || typing() || e.ctrlKey || e.metaKey || e.altKey || !KEYS.has(e.key)) return;
    e.preventDefault();
    post({ type: "key", key: e.key, shift: e.shiftKey });
  });
  for (const kind of ["pointerdown", "pointermove", "pointerup"]) {
    let sent = 0;
    real.listen.call(window, kind, (e) => {
      if (A.echo) return;
      if (kind === "pointerup") real.later(() => post({ type: "focus", typing: typing() }), 0);
      // An own page listens to the pointer itself, so the other window is told where it goes.
      if (!A.webNow || (kind === "pointermove" && real.now() - sent < 30)) return;
      sent = real.now();
      post({ type: "pointer", kind, x: e.clientX, y: e.clientY, down: e.buttons > 0 });
    }, true);
  }
  real.listen.call(window, "pointermove", () => {
    if (real.now() - told < 200) return;
    told = real.now();
    post({ type: "over" });
  }, true);

  post({ type: "ready" });
})();
