// The last script in an animation's frame: it says it is ready, takes a program from the window that made the frame, builds it, and
// plays, stops and draws moments as it is told. A moment is a step and the seconds in it; `carried` is how long the clock has run on
// while a step waited, so what swings goes on swinging. Every message is checked, on this side and on the other.
(() => {
  "use strict";
  const A = window.__anim;
  const { real } = A;
  // From here on the library is out of a program's reach, and so is the word that lets a script run (the policy's nonce).
  const { nonce } = document.currentScript;
  const seal = window.__seal;
  const make = document.createElement.bind(document);
  delete window.__anim;
  delete window.__seal;
  for (const node of document.querySelectorAll("script,meta")) node.remove();
  const post = (message) => real.post(message, "*");
  A.tell = post;

  const { logs, faultWords } = A;
  let job = null;
  let failed = false;
  A.fail = (error, line) => {
    if (failed) return;
    failed = true;
    playing = false;
    const at = line ?? error?.line ?? A.lineIn(error?.stack);
    // What was noticed on the way often names the cause: an input that is not there gives an empty table, and the fault comes later.
    post({ type: "error", message: faultWords(error).slice(0, 600), line: at > 0 ? at : null, stuck: error?.stuck === true, warnings: A.warnings.slice(0, 10), logs: logs.slice(0, 20) });
  };
  real.listen.call(window, "error", (e) => {
    e.preventDefault();
    if (!job) return;
    if (!e.error && /^Script error/.test(e.message)) return;
    if (/ResizeObserver/.test(e.message)) return;
    // Code the app could not read is given to the engine only to hear what is wrong with it; when the engine says nothing, the app does.
    if (job.unread && !(e.error instanceof SyntaxError)) return A.fail(new Error("This line cannot be read. Write it in a simpler way."), job.unread);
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
  let onTheWay = false;
  A.redraw = () => {
    if (!playing && !onTheWay) draw();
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
    // `stage.innerHTML = ...` and `document.body.innerHTML = ...` also take the library's own layers away: they come back on top, and
    // only what is there to be used takes the pointer from the page under it.
    if (!A.root.isConnected || A.root.parentNode !== A.stage) A.stage.appendChild(A.root);
    if (!A.stage.isConnected) document.body.appendChild(A.stage);
    if (A.hasPage()) A.lookOver();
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

  const settle = (to) => {
    const step = Math.min(last(), Math.max(0, Math.floor(to.step) || 0));
    const next = { step, time: A.clamp(Number(to.time) || 0, 0, 3600), carried: A.clamp(Number(to.carried) || 0, 0, 1e6) };
    if (to.end) next.time = steps[step].seconds;
    const back = clockOf(next) < A.now.L - 1e-6;
    // An own page can only go forward; and what a click set off is not part of the story: both begin again.
    if ((back && A.webNow) || (soiled && !to.keep)) again(back || soiled ? A.log.filter((e) => e.kind === "set") : []);
    moment = next;
    resting = 0;
  };
  const go = (to) => {
    settle(to);
    draw();
  };
  /** Goes to a moment that may be far off: what has to be worked out on the way is done in small parts, so the window stays awake. */
  const travel = async (to) => {
    settle(to);
    onTheWay = true;
    let worked = 0;
    for (let said = real.now(); built && !failed; ) {
      const from = real.now();
      A.turn();
      try {
        if (A.catchUp(storyOf(moment), clockOf(moment), moment.step, 60)) break;
      } catch (error) {
        return A.fail(error);
      }
      worked += real.now() - from;
      if (worked > 20_000) return A.fail(Object.assign(new Error("It takes too long to work out this moment. Do less in each frame, or work it out from the time alone."), { stuck: true }));
      if (real.now() - said > 1000) {
        said = real.now();
        post({ type: "busy" });
      }
      await A.breathe();
    }
    onTheWay = false;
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
  let slow = 0;
  let run = 0;
  /** One moment after the other, in one row only: a jump while it plays starts a new row, and the old one ends. */
  const goOn = () => {
    const mine = ++run;
    before = real.now();
    real.frame(() => frame(mine));
  };
  const frame = (mine) => {
    if (!playing || failed || mine !== run) return;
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
    // Each moment is within its second, but a program that needs much of one every time leaves the window nothing.
    slow = A.cost > 250 ? slow + A.cost : 0;
    if (slow > 5000) return A.fail(Object.assign(new Error(`Each moment takes about ${Math.round(A.cost)} ms to draw, so nothing else could go on, and it was ended. Draw fewer things, or do less in each frame.`), { stuck: true }));
    state(playing);
    if (playing) real.frame(() => frame(mine));
  };
  const play = () => {
    if (playing || failed || !built) return;
    const here = steps[moment.step];
    // At the end of a step, playing goes on with the next; at the very end, it begins again.
    if (moment.time >= here.seconds && !A.endless) go(moment.step < last() ? { step: moment.step + 1, time: 0, carried: moment.carried, keep: true } : { step: 0, time: 0 });
    playing = true;
    goOn();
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
    return ready();
  };
  const ready = async () => {
    const events = job.events ?? [];
    job.events = null;
    moment = { step: 0, time: 0, carried: 0 };
    draw();
    for (const event of events) A.act(event, true);
    if (job.at) await travel(job.at);
    if (failed) return;
    post({
      type: "built",
      steps: steps.map(({ name, seconds, loop, auto, notes }) => ({ name: name.slice(0, 120), seconds, loop, auto, notes: notes.slice(0, 4000) })),
      endless: A.endless,
      web: A.webNow,
      about: A.about ?? "",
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
    seal((name) => name === "meta" || name === "base" || A.warn(A.keptOut(name), null));
    const script = make("script");
    script.dataset.own = "";
    script.nonce = nonce;
    // Nobody can ask the element for its word, and once the program is read no script runs any more, in this page or in one inside it.
    for (const kind of [HTMLElement, SVGElement]) Object.defineProperty(kind.prototype, "nonce", { value: "", writable: true });
    Object.defineProperty(document, "currentScript", { value: null });
    script.textContent = `"use strict";${data.unread ? "throw 0;" : ""}\nfunction __animation() {\n${data.code}\n}\n//# sourceURL=animation.js`;
    document.head.appendChild(script);
    script.remove();
    const lock = Object.assign(make("meta"), { httpEquiv: "Content-Security-Policy", content: "script-src 'none'" });
    document.head.appendChild(lock);
    lock.remove();
    // A fault in the writing has been told by the error event.
    if (failed) return;
    if (typeof window.__animation !== "function") return A.fail(new Error("The code could not be read."));
    return start(true);
  };

  /** What the app asks to know, at the moment it names or at this one. */
  const answer = async (data) => {
    if (data.step !== undefined) {
      playing = false;
      await travel(data);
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
        await travel(data);
        if (failed) return;
        out.again = A.mark();
      }
    } catch (error) {
      return A.fail(error);
    }
    if (data.want.includes("state")) out.events = A.log.slice();
    post(out);
  };

  const does = {
    load: (data) => job === null && load(data),
    tex: async (data) => {
      keepTex(data.found ?? {});
      texDue = false;
      if (!built || steps.length === 0) return;
      const at = moment;
      const { log } = A;
      const early = job.events !== null;
      if (early) return start(rounds < 6);
      again(log);
      await travel({ ...at, keep: true });
      if (!texDue) for (const question of waiting.splice(0)) await answer(question);
    },
    play,
    pause: () => {
      playing = false;
      state();
    },
    go: async (data) => {
      const was = playing;
      playing = false;
      await travel(data);
      if (failed) return;
      if (data.play ?? was) {
        playing = true;
        goOn();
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
  // One after another: some take a while, and what is asked next is about the moment they lead to.
  const todo = [];
  let busy = false;
  const work = async () => {
    if (busy) return;
    busy = true;
    while (todo.length) {
      const data = todo.shift();
      // Of a line of the time that is pulled along, only the last place counts.
      if (data.type === "go" && todo[0]?.type === "go") continue;
      if (failed || (!built && !["load", "tex"].includes(data.type))) continue;
      const done = does[data.type](data);
      if (done instanceof Promise) await done.catch(A.fail);
    }
    busy = false;
  };
  const parent = window.parent;
  real.listen.call(window, "message", (e) => {
    // Only the window that holds this frame may tell it what to do.
    if (e.source !== parent || !e.data || typeof e.data.type !== "string" || !Object.hasOwn(does, e.data.type)) return;
    if (!job && e.data.type !== "load") return;
    // Whether it is still awake is answered at once.
    if (e.data.type === "ask" && !e.data.want.length && e.data.step === undefined) return post({ type: "answer", id: e.data.id, step: moment.step, time: moment.time });
    todo.push(e.data);
    void work();
  });

  post({ type: "ready" });
})();
