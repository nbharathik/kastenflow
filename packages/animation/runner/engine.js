// Draws a moment. The values of every thing are worked out from the story and the clock, what follows other things is brought up to
// date, and only what changed is written to the picture. Also here: `always`, `redraw`, `draw`, `simulate` and the program's own page.
(() => {
  "use strict";
  const A = window.__anim;
  const { api, svg } = A;

  const guarded = (run, ...args) => {
    A.theirs = true;
    try {
      return run(...args);
    } finally {
      A.theirs = false;
    }
  };

  // --- What a program asks to be done at every moment -----------------------------------------------------------------------------------------
  const usesClock = (run) => {
    if (run.length > 0) A.endless = true;
  };
  /** Runs at every moment, after the story: for what follows other things. With a parameter it is given the time. */
  api.always = (run) => {
    if (typeof run !== "function") return A.warn("always needs a function: always(() => { dot.x = angle.value * 100; }).");
    usesClock(run);
    A.always.push({ run });
  };
  /** A thing that is made anew at every moment, for what cannot be changed into place. */
  api.redraw = (make) => {
    if (typeof make !== "function") return A.warn("redraw needs a function that makes things: redraw(() => circle({ r: radius.value }))."), api.group();
    usesClock(make);
    const group = api.group();
    A.always.push({
      run: () => {
        const made = [guarded(make, A.now.L)].flat(4).filter((t) => t instanceof A.Thing);
        for (const old of group.children) old.node.remove();
        group.children = [];
        for (const thing of made) {
          A.adopt(group, thing);
          paintAll(thing);
        }
      },
      own: true,
    });
    return group;
  };
  api.time = () => {
    A.endless = true;
    return A.now.L;
  };

  // --- A drawing for each moment ------------------------------------------------------------------------------------------------------------------
  /**
   * `draw((t, s) => { ... })`: the whole picture from the moment alone, on a canvas (`s.ctx`, in the picture's units) or as things or
   * SVG text that the function returns.
   */
  api.draw = (run) => {
    if (typeof run !== "function") return A.warn("draw needs a function: draw((t, s) => { s.ctx.fillRect(...) }).");
    A.endless = true;
    const layer = svg("g");
    A.root.appendChild(layer);
    let canvas = null;
    let ctx = null;
    let used = false;
    const s = {
      width: A.W,
      height: A.H,
      theme: A.theme,
      color: (name) => A.css(name),
      get ctx() {
        if (!canvas) {
          canvas = document.createElement("canvas");
          canvas.className = "layer";
          A.stage.insertBefore(canvas, A.root);
          ctx = canvas.getContext("2d");
        }
        if (!used) {
          used = true;
          const k = A.sharp;
          const [w, h] = [Math.round(A.W * k), Math.round(A.H * k)];
          if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
          }
          ctx.reset?.();
          ctx.setTransform(k, 0, 0, k, 0, 0);
          ctx.clearRect(0, 0, A.W, A.H);
          Object.assign(ctx, { lineCap: "round", lineJoin: "round", font: `24px ${A.theme.font}`, fillStyle: A.css("accent"), strokeStyle: A.css("text"), lineWidth: 3, textAlign: "center", textBaseline: "middle" });
        }
        return ctx;
      },
    };
    A.always.push({
      run: () => {
        used = false;
        s.time = A.now.L;
        const made = guarded(run, A.now.L, s);
        if (typeof made === "string") layer.innerHTML = made;
        else if (made !== undefined && made !== null) {
          const things = [made].flat(4).filter((t) => t instanceof A.Thing);
          layer.replaceChildren(...things.map((t) => t.node));
          things.forEach(paintAll);
        }
        if (canvas && !used) s.ctx;
      },
      own: true,
    });
  };

  // --- Things that move by a rule ---------------------------------------------------------------------------------------------------------------------
  const STEP = 1 / 120;
  /**
   * `simulate({ start: () => ({ angle: 1, speed: 0 }), step: (s, dt) => { ... } })`: a state that goes on by small equal steps. What it
   * returns has the state's values at the moment that is drawn. When a person changes a value `start` reads, it begins again from there.
   */
  api.simulate = (options = {}) => {
    const { start = () => ({}), step } = options;
    if (typeof step !== "function") return A.warn("simulate needs start and step: simulate({ start: () => ({ x: 0, v: 1 }), step: (s, dt) => { s.x += s.v * dt; } })."), {};
    A.endless = true;
    const first = typeof start === "function" ? start : () => ({ ...start });
    const out = {};
    const sim = { reads: new Set(), kept: [], held: false };
    const begin = () => {
      A.reading = sim.reads;
      A.seedAt(0);
      try {
        return structuredClone(guarded(first));
      } finally {
        A.reading = null;
      }
    };
    const at = (L) => {
      let i = sim.kept.length - 1;
      while (i > 0 && sim.kept[i].L > L + 1e-9) i--;
      const from = sim.kept[i];
      if (L < from.L) return structuredClone(from.state);
      const state = structuredClone(from.state);
      const steps = Math.min(120 * 600, Math.floor((L - from.L) / STEP + 1e-6));
      A.theirs = true;
      try {
        const before = Math.round(from.L / STEP);
        for (let n = 1; n <= steps; n++) {
          A.seedAt(before + n);
          const next = step(state, STEP, from.L + n * STEP);
          if (next && typeof next === "object" && next !== state) Object.assign(state, next);
          if (n % 60 === 0 && i === sim.kept.length - 1) sim.kept.push({ L: from.L + n * STEP, state: structuredClone(state) }), i++;
        }
      } finally {
        A.theirs = false;
      }
      return state;
    };
    const kindle = () => sim.kept.length || sim.kept.push({ L: 0, state: begin() });
    /** Works the states out as far as `L`, half a second at a time; false when `until` came first. */
    sim.ahead = (L, until) => {
      if (A.changed.size || sim.held) return true;
      kindle();
      for (let last = sim.kept.at(-1).L; last + 0.5 < L && sim.kept.length < 1200; last = sim.kept.at(-1).L) {
        if (A.real.now() > until) return false;
        at(last + 0.5);
      }
      return true;
    };
    sim.update = (L, changed) => {
      kindle();
      if (changed?.size) {
        const again = [...changed].some((v) => sim.reads.has(v));
        sim.held = again && [...changed].some((v) => sim.reads.has(v) && v.held);
        const state = again ? begin() : sim.last ?? at(L);
        sim.kept = sim.kept.filter((k) => k.L < L);
        sim.kept.push({ L, state });
      } else if (sim.held) {
        sim.kept = [...sim.kept.filter((k) => k.L < L), { L, state: begin() }];
      }
      sim.last = at(L);
      Object.assign(out, sim.last);
    };
    A.sims.push(sim);
    try {
      Object.assign(out, begin());
    } catch (error) {
      // `start` may name what is written further down: it is asked again when the first moment is drawn.
      if (!(error instanceof ReferenceError)) throw error;
    }
    return out;
  };

  // --- One moment ------------------------------------------------------------------------------------------------------------------------------------------
  const paintAll = (thing) => {
    thing.paint();
    for (const child of thing.children) paintAll(child);
  };

  /** Every value as the story and what people did have it at a moment. */
  const setAt = (T, L, seg) => {
    A.mode = "draw";
    A.now = { T, L, seg };
    for (const thing of A.things) {
      if (thing.touched) {
        for (const prop in thing.touched) if (!thing.tracks[prop]) thing.put(prop, thing.touched[prop]);
        thing.touched = null;
      }
      for (const prop in thing.tracks) thing.put(prop, A.valueAt(thing.tracks[prop], T, seg));
    }
    for (const thing of A.handled) {
      for (const prop in thing.hand) {
        const value = A.handValue(thing, prop, T, seg);
        if (value !== undefined) thing.put(prop, value);
      }
    }
    for (const thing of A.acted) for (const prop in thing.acts) if (thing.acts[prop][0].t0 <= L) thing.put(prop, A.valueAt(thing.acts[prop], L, 0));
  };

  /**
   * Brings what goes on by itself (ordinary web code, simulations) as far as a moment, for no longer than `ms`: false when it is not
   * there yet. So a jump over a long time leaves the window air, and what one moment may take stays short.
   */
  A.catchUp = (T, L, seg, ms) => {
    const until = A.real.now() + ms;
    setAt(T, L, seg);
    try {
      return (!A.webNow || A.runTo(L * 1000, until)) && A.sims.every((sim) => sim.ahead(L, until));
    } finally {
      A.mode = "still";
    }
  };

  /** Works out and draws the moment: story time `T` in the step `seg`, on the clock `L`. */
  A.drawAt = (T, L, seg) => {
    const started = A.real.now();
    setAt(T, L, seg);
    if (A.webNow) A.runTo(L * 1000);
    else A.clock.ms = L * 1000;
    A.reseed(20240607);
    const changed = A.changed.size ? new Set(A.changed) : null;
    A.changed.clear();
    for (const sim of A.sims) sim.update(L, changed);
    for (const thing of A.lives) {
      for (const prop in thing.live) {
        const value = guarded(thing.live[prop], L);
        if (typeof value === "number" && !Number.isFinite(value)) continue;
        if (prop === "x" || prop === "y") thing[prop] = value;
        else if (thing.now[prop] !== value) {
          thing.touched ??= {};
          if (!(prop in thing.touched)) thing.touched[prop] = thing.now[prop];
          thing.put(prop, value);
        }
      }
    }
    for (const one of A.always) {
      if (one.own) one.run();
      else guarded(one.run, L);
    }
    for (const control of A.refresh) control.def.refresh();
    for (const thing of A.followers) thing.dirty = true;
    for (const thing of A.things) if (thing.dirty) thing.paint();
    A.mode = "still";
    A.cost = A.real.now() - started;
  };

  // --- Building a program --------------------------------------------------------------------------------------------------------------------------------------
  A.inputs = {};
  A.sharp = 1;
  const kept = new Set(document.head.childNodes);

  /** An empty stage of the given size. */
  A.clear = (width, height) => {
    A.W = width;
    A.H = height;
    A.forget();
    A.forgetThings();
    A.forgetTargets();
    A.newStory();
    A.newPeople();
    A.acted.clear();
    A.refresh.clear();
    A.sims = [];
    A.warnings = [];
    A.heading = A.footing = null;
    A.about = "";
    A.webNow = false;
    api.center = [width / 2, height / 2];
    for (const node of [...document.head.childNodes]) if (!kept.has(node)) node.remove();
    document.body.replaceChildren();
    A.stage = document.createElement("div");
    A.stage.id = "stage";
    A.root = svg("svg", { id: "things", viewBox: `0 0 ${width} ${height}`, xmlns: "http://www.w3.org/2000/svg" });
    A.stage.appendChild(A.root);
    document.body.appendChild(A.stage);
    document.body.style.cssText = `color:${A.css("text")};font-family:${A.theme.font}`;
    api.stage = A.stage;
    api.root = A.root;
    api.theme = A.theme;
    api.palette = ["accent", "accent2", "accent3", "accent4", "accent5", "accent6"];
  };
  A.sims = [];

  // Canvases that ordinary web code makes keep the size it gives them and are drawn at the screen's real pixels.
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (kind, ...more) {
    const ctx = getContext.call(this, kind, ...more);
    if (!A.theirs || kind !== "2d" || this.__sharp || !ctx) return ctx;
    this.__sharp = true;
    const real = { w: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width"), h: Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height") };
    let [w, h] = [this.width, this.height];
    const set = ctx.setTransform.bind(ctx);
    const k = () => A.sharp;
    const size = () => {
      real.w.set.call(this, Math.round(w * k()));
      real.h.set.call(this, Math.round(h * k()));
      if (!this.style.width) this.style.width = `${w}px`;
      if (!this.style.height) this.style.height = `${h}px`;
      set(k(), 0, 0, k(), 0, 0);
    };
    Object.defineProperty(this, "width", { get: () => w, set: (v) => ((w = Number(v) || 0), (this.style.width = `${w}px`), size()) });
    Object.defineProperty(this, "height", { get: () => h, set: (v) => ((h = Number(v) || 0), (this.style.height = `${h}px`), size()) });
    ctx.setTransform = (a, b, c, d, e, f) => (a instanceof DOMMatrix || (a && typeof a === "object") ? set(new DOMMatrix([a.a, a.b, a.c, a.d, a.e, a.f].map((v) => v * k()))) : set(a * k(), b * k(), c * k(), d * k(), e * k(), f * k()));
    ctx.resetTransform = () => set(k(), 0, 0, k(), 0, 0);
    size();
    return ctx;
  };
})();
