// The story: what happens, written down once and in order. `play` puts changes on a time line, `wait` leaves a pause and `step`
// marks where the presenter goes on. Nothing runs while it is written; a moment is drawn from the time line whenever it is asked for.
(() => {
  "use strict";
  const A = window.__anim;
  const { api, clamp } = A;

  A.newStory = () => {
    A.story = { cursor: 0, seg: 0, steps: [{ name: "Start", at: 0, loop: false, auto: false, notes: "", line: null }], end: 0 };
    A.followers = new Set();
    A.always = [];
    A.now = { T: 0, L: 0, seg: 0 };
    A.endless = false;
    A.acting = null;
  };
  A.newStory();

  // --- One change of one value ---------------------------------------------------------------------------------------------------------
  /** Notes that `prop` of a thing goes to `to` between two moments. What a person sets off runs on the clock, over the story. */
  A.track = (thing, prop, { t0, t1, to, from, ease = A.easeOf(), mix, back }) => {
    const react = A.mode === "react";
    const list = react ? ((thing.acts ??= {})[prop] ??= []) : (thing.tracks[prop] ??= []);
    const seg = react ? 0 : A.story.seg;
    const start = from !== undefined ? from : react ? (list.length ? A.valueAt(list, t0, 0) : thing.now[prop]) : list.length ? A.valueAt(list, t0, seg) : thing.now[prop];
    const track = { t0, t1, to, from: start, ease, mix, back, seg };
    let i = list.length;
    while (i > 0 && list[i - 1].seg === seg && list[i - 1].t0 > t0) i--;
    list.splice(i, 0, track);
    if (react) A.acted.add(thing);
    else thing.now[prop] = back ? start : mix ? mix(1) : to;
  };
  A.acted = new Set();

  /** A thing that is brought in is not there before. */
  A.enter = (thing, t0) => {
    if (A.mode === "react") {
      A.track(thing, "shown", { t0, t1: t0, to: true, from: thing.now.shown });
      return;
    }
    if (!thing.entered) thing.tracks.shown = [{ t0, t1: t0, from: false, to: true, ease: (p) => p, seg: A.story.seg }];
    else A.track(thing, "shown", { t0, t1: t0, to: true });
    thing.now.shown = true;
    thing.entered = true;
  };
  A.leave = (thing, t1) => A.track(thing, "shown", { t0: t1, t1, to: false });

  // --- Animations: small plans that write changes when they are played -------------------------------------------------------------------
  class Plan {
    constructor(usual, begin, options = {}) {
      this.usual = usual;
      this.begin = begin;
      this.options = options;
    }
    /** How long it takes, when `over` (seconds given to `play`) does not say otherwise. */
    length(over) {
      return Math.max(0, Number(this.options.seconds ?? over ?? this.usual)) + (this.options.delay ?? 0);
    }
    write(t0, over, ease, stretch = 1) {
      const from = t0 + (this.options.delay ?? 0) * stretch;
      const seconds = Math.max(0, Number(this.options.seconds ?? over ?? this.usual)) * stretch;
      this.begin(from, from + seconds, A.easeOf(this.options.ease ?? ease));
      return from + seconds;
    }
  }
  A.Plan = Plan;
  class Many extends Plan {
    constructor(plans, gapOf, options) {
      super(0, null, options);
      this.plans = plans;
      this.gapOf = gapOf;
    }
    natural(over) {
      let at = 0;
      let end = 0;
      this.plans.forEach((plan, i) => {
        const done = at + plan.length(over);
        end = Math.max(end, done);
        at = this.gapOf(i, at, done);
      });
      return end;
    }
    length(over) {
      return (this.options.seconds ?? (this.whole ? over : undefined) ?? this.natural(this.whole ? undefined : over)) + (this.options.delay ?? 0);
    }
    write(t0, over, ease, stretch = 1) {
      const total = this.options.seconds ?? (this.whole ? over : undefined);
      const inner = this.whole || this.options.seconds !== undefined ? undefined : over;
      const by = stretch * (total !== undefined ? total / (this.natural(inner) || 1) : 1);
      const start = t0 + (this.options.delay ?? 0) * stretch;
      let at = 0;
      let end = start;
      this.plans.forEach((plan, i) => {
        const done = plan.write(start + at * by, inner, this.options.ease ?? ease, by);
        end = Math.max(end, done);
        at = this.gapOf(i, at, at + plan.length(inner));
      });
      return end;
    }
  }

  const NO_OPTIONS = new Set(["seconds", "ease", "delay"]);
  const TIME_WORDS = { duration: "seconds", run_time: "seconds", runTime: "seconds", time: "seconds", easing: "ease", rate_func: "ease", rateFunc: "ease", offset: "delay" };
  /** The options of an animation: seconds, ease, delay, and those of its own. A bare number is the seconds. */
  const timing = (options, own = []) => {
    if (typeof options === "number") return { seconds: options };
    const out = {};
    for (const key in options ?? {}) {
      const name = TIME_WORDS[key] ?? key;
      if (NO_OPTIONS.has(name) || own.includes(name)) out[name] = options[key];
      else A.warn(`An animation has no option “${key}”. It has: ${[...NO_OPTIONS, ...own].join(", ")}.`);
    }
    if (out.seconds !== undefined && !(Number(out.seconds) >= 0)) {
      A.warn("seconds must be a number.");
      delete out.seconds;
    }
    return out;
  };
  A.timing = timing;

  const lastOptions = (args) => (A.isPlain(args.at(-1)) ? args.pop() : {});
  /** What can be played: plans, lists of them, and a thing by itself, which is then drawn. */
  const plansOf = (args, what) => {
    const out = [];
    for (const arg of args) {
      if (arg instanceof Plan) out.push(arg);
      else if (Array.isArray(arg)) out.push(new Many(plansOf(arg, what), (_, at) => at, {}));
      else if (arg instanceof A.Thing) out.push(api.create(arg));
      else if (arg?.pause !== undefined) {
        // `wait(1)` written inside a list has already moved the story on: that is taken back, and the pause comes in its turn.
        if (A.story.cursor === arg.after) A.story.cursor = arg.before;
        out.push(new Plan(arg.pause, () => {}));
      } else if (arg !== undefined && arg !== null) A.warn(`${what} takes animations such as fadeIn(thing) or thing.to({ x: 300 }).`);
    }
    return out;
  };

  api.together = (...args) => {
    const options = timing(lastOptions(args));
    return new Many(plansOf(args, "together"), (_, at) => at, options);
  };
  A.together = api.together;
  api.chain = (...args) => {
    const options = timing(lastOptions(args));
    const many = new Many(plansOf(args, "chain"), (_, __, done) => done, options);
    many.whole = true;
    return many;
  };
  /** Each a little after the one before. */
  api.stagger = (list, gap = 0.1, options = {}) => {
    let plans = list;
    if (typeof list === "number") [plans, gap] = [gap, list];
    if (A.isPlain(gap)) [gap, options] = [gap.gap ?? gap.lag ?? 0.1, { ...gap, gap: undefined, lag: undefined }];
    for (const key in options) if (options[key] === undefined) delete options[key];
    const many = new Many(plansOf(Array.isArray(plans) ? plans.flat() : [plans], "stagger"), (_, at) => at + gap, timing(options));
    many.whole = true;
    return many;
  };

  /** Plays animations now, together; the story goes on when the last has ended. */
  api.play = (...args) => {
    const options = timing(lastOptions(args));
    const plans = plansOf(args, "play");
    const react = A.mode === "react";
    const from = react ? Math.max(A.now.L, A.actEnd ?? 0) : A.story.cursor;
    const start = from + (options.delay ?? 0);
    let end = start;
    for (const plan of plans) end = Math.max(end, plan.write(start, options.seconds, options.ease));
    if (react) A.actEnd = end;
    else {
      A.story.cursor = end;
      A.story.end = Math.max(A.story.end, end);
    }
  };
  api.wait = (seconds = 1) => {
    if (A.mode === "react") {
      A.actEnd = Math.max(A.now.L, A.actEnd ?? 0) + seconds;
      return { pause: seconds };
    }
    const before = A.story.cursor;
    A.story.cursor += Math.max(0, Number(seconds) || 0);
    A.story.end = Math.max(A.story.end, A.story.cursor);
    return { pause: seconds, before, after: A.story.cursor };
  };

  /** Waits for the presenter; what follows is the step called `name`. */
  api.step = (name, options = {}) => {
    if (A.mode !== "build") return;
    if (A.isPlain(name)) [name, options] = [name.name, name];
    const { story } = A;
    const step = { name: String(name ?? `Step ${story.steps.length}`), at: story.cursor, loop: options.loop === true, auto: options.next === "auto" || options.next === true || options.auto_next === true, notes: String(options.notes ?? ""), line: A.lineNow() };
    for (const key in options) if (!["name", "loop", "next", "notes", "auto_next"].includes(key)) A.warn(`step has no option “${key}”. It has: loop, next, notes.`);
    if (story.steps.length > 60) throw new Error("An animation has at most 60 steps.");
    story.steps.push(step);
    story.seg = story.steps.length - 1;
  };

  /** A first `step` with nothing played before it names the beginning: no click on a picture that waits. */
  A.joinStart = () => {
    const { steps } = A.story;
    if (steps.length < 2 || steps[1].at > 0) return;
    steps.shift();
    for (const thing of A.things) for (const prop in thing.tracks) for (const track of thing.tracks[prop]) track.seg = Math.max(0, track.seg - 1);
  };

  // --- What things can do -------------------------------------------------------------------------------------------------------------------
  const plan = (usual, options, begin, own) => new Plan(usual, begin, timing(options, own));
  const need = (thing, what) => {
    if (thing instanceof A.Thing) return true;
    A.warn(`${what} needs a thing, such as circle(...) or text(...).`);
    return false;
  };
  const NOTHING = new Plan(0, () => {});
  const parts = (thing) => (thing.kind === "group" ? thing.children : [thing]);

  /** Drawn line by line; a group part after part. */
  api.create = (thing, options) => {
    if (Array.isArray(thing)) return api.together(...thing.map((t) => api.create(t, options)));
    if (!need(thing, "create")) return NOTHING;
    const leaves = [];
    const collect = (t) => (t.kind === "group" ? t.children.forEach(collect) : leaves.push(t));
    collect(thing);
    return plan(thing.kind === "text" ? 0.7 : 0.9, options, (t0, t1, ease) => {
      A.enter(thing, t0);
      if (thing.kind !== "group") return A.track(thing, "drawn", { t0, t1, from: 0, to: 1, ease });
      const n = leaves.length;
      const each = (t1 - t0) / (1 + (n - 1) * 0.25);
      leaves.forEach((leaf, i) => leaf.now.drawn === 1 && !leaf.tracks.drawn && A.track(leaf, "drawn", { t0: t0 + i * each * 0.25, t1: t0 + i * each * 0.25 + each, from: 0, to: 1, ease }));
    });
  };
  const signs = (thing) => (thing.kind === "text" || thing.kind === "codeLine" ? String(thing.now.text ?? "").length : thing.kind === "formula" ? String(thing.now.tex).length / 1.6 : 10);
  /** Written sign by sign. */
  api.write = (thing, options) => {
    if (Array.isArray(thing)) return api.together(...thing.map((t) => api.write(t, options)));
    if (!need(thing, "write")) return NOTHING;
    if (thing.kind === "group") return api.create(thing, options ?? {});
    return plan(clamp(signs(thing) * 0.045, 0.5, 2.4), options, (t0, t1, ease) => {
      A.enter(thing, t0);
      A.track(thing, thing.kind === "text" || thing.kind === "codeLine" ? "typed" : "drawn", { t0, t1, from: 0, to: 1, ease });
    });
  };
  /** Typed at an even pace, as on a keyboard. */
  api.typeOut = (thing, options) => {
    if (!need(thing, "typeOut")) return NOTHING;
    const lines = parts(thing);
    const all = lines.reduce((sum, t) => sum + signs(t), 0) || 1;
    return plan(clamp(all * 0.05, 0.6, 8), options, (t0, t1) => {
      A.enter(thing, t0);
      let at = t0;
      for (const line of lines) {
        const end = at + ((t1 - t0) * signs(line)) / all;
        A.track(line, "typed", { t0: at, t1: Math.max(end, at + 0.01), from: 0, to: 1, ease: (p) => p });
        at = end;
      }
    });
  };

  const AWAY = { left: [-1, 0], right: [1, 0], top: [0, -1], up: [0, -1], bottom: [0, 1], down: [0, 1] };
  const slide = (options) => {
    const from = options?.from ?? options?.shift ?? options?.to;
    if (Array.isArray(from)) return from;
    const way = AWAY[from];
    return way ? way.map((v) => v * (options.distance ?? 28)) : [0, 0];
  };
  const own = (thing) => (thing.def.points ? ["dx", "dy"] : ["x", "y"]);
  api.fadeIn = (thing, options) => {
    if (Array.isArray(thing)) return api.together(...thing.map((t) => api.fadeIn(t, options)));
    if (!need(thing, "fadeIn")) return NOTHING;
    return plan(0.6, options, (t0, t1, ease) => {
      A.enter(thing, t0);
      A.track(thing, "fade", { t0, t1, from: 0, to: 1, ease });
      slide(options).forEach((by, i) => {
        const p = own(thing)[i];
        if (by) A.track(thing, p, { t0, t1, from: thing.now[p] + by, to: thing.now[p], ease: A.easeOf("out") });
      });
    }, ["from", "shift", "distance", "scale"]);
  };
  api.fadeOut = (thing, options) => {
    if (Array.isArray(thing)) return api.together(...thing.map((t) => api.fadeOut(t, options)));
    if (!need(thing, "fadeOut")) return NOTHING;
    return plan(0.5, options, (t0, t1, ease) => {
      thing.entered = true;
      A.track(thing, "fade", { t0, t1, to: 0, ease });
      slide(options).forEach((by, i) => by && A.track(thing, own(thing)[i], { t0, t1, to: thing.now[own(thing)[i]] + by, ease }));
      A.leave(thing, t1);
    }, ["to", "shift", "distance"]);
  };

  /** Changes values over time. Places work too: `c.to({ at: above(other) })`. */
  A.changeTo = (thing, values, seconds, ease) => {
    const options = A.isPlain(seconds) ? { ...seconds } : { seconds, ease };
    const wanted = {};
    for (const key in values) {
      const word = TIME_WORDS[key] ?? key;
      if (NO_OPTIONS.has(word) && !(thing.def.names ?? []).includes(key)) options[word] ??= values[key];
      else wanted[key] = values[key];
    }
    for (const key in options) if (options[key] === undefined) delete options[key];
    return plan(0.8, options, (t0, t1, e) => {
      if (!(thing instanceof A.Value)) thing.entered = true;
      const places = [];
      for (const [key, end, i] of [["x1", "from", 0], ["y1", "from", 1], ["x2", "to", 0], ["y2", "to", 1]]) {
        if (thing.kind !== "line" || !(key in wanted)) continue;
        wanted[end] ??= [...A.pair(thing.now[end])];
        wanted[end][i] = wanted[key];
        delete wanted[key];
      }
      for (const key in wanted) {
        let prop = A.optionOf(thing.def, key, thing.def.name ?? thing.kind);
        // Of a shape that is filled, its colour is the fill.
        if (prop === "color" && thing.now.fill !== undefined && thing.now.fill !== "none" && thing.now.color === undefined) prop = "fill";
        if (!prop || prop === "name" || prop === "label") continue;
        let to = wanted[key];
        if (A.PLACES.has(prop)) {
          places.push([prop, to]);
          continue;
        }
        if (typeof to === "function") to = to(thing.now[prop]);
        if (A.COLOURS.has(prop)) {
          const closed = typeof thing.def.closed === "function" ? thing.def.closed(thing) : thing.def.closed !== false;
          const [fill, stroke] = A.paints(thing.now, closed);
          const from = thing.now[prop] ?? (prop === "fill" ? fill : stroke);
          if (thing.now[prop] === undefined && !thing.tracks[prop] && prop !== "color") thing.now[prop] = from ?? "none";
          A.track(thing, prop, { t0, t1, to, ease: e, mix: (p) => (p <= 0 ? from : p >= 1 ? to : A.mixColour(from, to, p)) });
        } else A.track(thing, prop, { t0, t1, to, ease: e });
      }
      if (!places.length) return;
      // Where it would stand is found by putting it there, and then it is led there.
      const [px, py] = own(thing);
      const before = [thing.now[px], thing.now[py]];
      const goal = A.whereWould(thing, places);
      thing.now[px] = before[0];
      thing.now[py] = before[1];
      if (goal[0] !== before[0] || places.some(([p]) => p === "x" || p === "at")) A.track(thing, px, { t0, t1, to: goal[0], ease: e });
      if (goal[1] !== before[1] || places.some(([p]) => p === "y" || p === "at")) A.track(thing, py, { t0, t1, to: goal[1], ease: e });
    });
  };
  A.whereWould = (thing, places) => {
    const [px, py] = own(thing);
    const mode = A.mode;
    A.mode = "draw";
    A.settle(thing, places);
    A.mode = mode;
    thing.touched = null;
    return [thing.now[px], thing.now[py]];
  };

  /** One thing becomes another: its outline changes into the other's, or it fades over while it moves. The other is there afterwards. */
  api.transform = (a, b, options) => {
    if (!need(a, "transform") || !need(b, "transform")) return NOTHING;
    return plan(1, options, (t0, t1, ease) => {
      const from = A.outlineOnStage(a);
      const to = from && A.outlineOnStage(b);
      const [boxA, boxB] = [a.stageBox(), b.stageBox()];
      A.leave(a, from && to ? t0 : t1);
      a.now.shown = false;
      a.gone = b;
      A.enter(b, t0);
      if (from && to) {
        const goal = A.lineUp(from, to);
        const closed = a.def.closed !== false;
        const colours = [A.paints(a.now, closed), a.now.thickness];
        const m = b.matrix(false);
        const [x, y] = [m[4], m[5]];
        b.morphFrom = true;
        b.morphPoints = (p) => goal.map((q, i) => [A.lerp(from[i][0], q[0], p) - x, A.lerp(from[i][1], q[1], p) - y]);
        b.morphPaint = (p) => {
          const mine = A.paints(b.now, b.def.closed !== false);
          return { fill: A.mixColour(colours[0][0], mine[0], p), stroke: A.mixColour(colours[0][1], mine[1], p), thickness: A.lerp(colours[1] ?? 3, b.now.thickness ?? 3, p) };
        };
        A.track(b, "morph", { t0, t1, from: 0, to: 1, ease });
        if (b.labelText) A.track(b.labelText, "fade", { t0: (t0 + t1) / 2, t1, from: 0, to: 1, ease });
        return;
      }
      const shift = [(boxB[0] + boxB[2] - boxA[0] - boxA[2]) / 2, (boxB[1] + boxB[3] - boxA[1] - boxA[3]) / 2];
      const [ax, ay] = own(a);
      const [bx, by] = own(b);
      A.track(a, ax, { t0, t1, to: a.now[ax] + shift[0], ease });
      A.track(a, ay, { t0, t1, to: a.now[ay] + shift[1], ease });
      A.track(b, bx, { t0, t1, from: b.now[bx] - shift[0], to: b.now[bx], ease });
      A.track(b, by, { t0, t1, from: b.now[by] - shift[1], to: b.now[by], ease });
      A.track(a, "fade", { t0, t1: t0 + (t1 - t0) * 0.7, to: 0, ease });
      A.track(b, "fade", { t0: t0 + (t1 - t0) * 0.3, t1, from: 0, to: 1, ease });
    });
  };

  /** Grows from an edge, its middle, or another thing. */
  api.growFrom = (thing, from = "center", options) => {
    if (Array.isArray(thing)) return api.together(...thing.map((t) => api.growFrom(t, from, options)));
    if (!need(thing, "growFrom")) return NOTHING;
    if (A.isPlain(from)) [from, options] = ["center", from];
    return plan(0.7, options, (t0, t1, ease) => {
      const flat = from === "bottom" || from === "top";
      const wide = from === "left" || from === "right";
      thing.growFrom = {
        across: !flat,
        down: !wide,
        point: () => {
          const b = thing.def.box(thing);
          if (from instanceof A.Thing || Array.isArray(from)) {
            const p = A.pair(from);
            const m = thing.matrix(false);
            return [p[0] - m[4], p[1] - m[5]];
          }
          return [from === "left" ? b[0] : from === "right" ? b[2] : (b[0] + b[2]) / 2, from === "top" ? b[1] : from === "bottom" ? b[3] : (b[1] + b[3]) / 2];
        },
      };
      A.enter(thing, t0);
      A.track(thing, "grow", { t0, t1, from: 0, to: 1, ease });
      // Words on it are not squeezed: they come when there is room for them.
      if (flat !== wide && thing.labelText) A.track(thing.labelText, "fade", { t0: A.lerp(t0, t1, 0.7), t1, from: 0, to: 1, ease: (p) => p });
    });
  };
  api.growUp = (thing, options) => api.growFrom(thing, "bottom", options);
  api.grow = (thing, options) => api.growFrom(thing, "center", options);

  /** Swells for a moment and takes the light: look here. */
  api.indicate = (thing, options) => {
    if (Array.isArray(thing)) return api.together(...thing.map((t) => api.indicate(t, options)));
    if (!need(thing, "indicate")) return NOTHING;
    return plan(0.9, options, (t0, t1) => {
      for (const part of thing.kind === "group" ? [thing, ...thing.children] : [thing]) A.track(part, "pulse", { t0, t1, from: 0, to: part === thing ? 1 : 0.6, ease: A.easeOf("thereAndBack"), back: true });
    });
  };
  /** Moves along a path or a list of points. */
  api.moveAlong = (thing, path, options) => {
    if (!need(thing, "moveAlong")) return NOTHING;
    return plan(1.6, options, (t0, t1, ease) => {
      const points = Array.isArray(path) ? A.sample(A.polyline(path.map((p) => A.pair(p))), 160) : (A.outlineOnStage(path) ?? [thing.point()]);
      const at = (i) => (p) => {
        const f = clamp(p) * (points.length - 1);
        const k = Math.min(points.length - 2, Math.floor(f));
        return points.length < 2 ? points[0][i] : A.lerp(points[k][i], points[k + 1][i], f - k);
      };
      thing.entered = true;
      const [px, py] = own(thing);
      const b = thing.stageBox();
      const off = [thing.now[px] - (b[0] + b[2]) / 2, thing.now[py] - (b[1] + b[3]) / 2];
      A.track(thing, px, { t0, t1, to: 0, ease, mix: (p) => at(0)(p) + off[0] });
      A.track(thing, py, { t0, t1, to: 0, ease, mix: (p) => at(1)(p) + off[1] });
    });
  };
  /** Counts a number up or down, in a text or a value. Words round the number stay. */
  api.countTo = (thing, to, options) => {
    if (thing instanceof A.Value) return thing.to(to, options);
    if (!need(thing, "countTo")) return NOTHING;
    return plan(1.2, options, (t0, t1, ease) => {
      const said = String(thing.now.text ?? "0");
      const found = /[-−]?\d[\d,]*(?:\.\d+)?/.exec(said) ?? [""];
      const from = Number(found[0].replace(/,/g, "").replace("−", "-")) || 0;
      const [before, after] = found[0] ? [said.slice(0, found.index), said.slice(found.index + found[0].length)] : [said, ""];
      const places = Math.max(...[from, to].map((n) => (String(n).split(".")[1] ?? "").length));
      thing.entered = true;
      A.track(thing, "text", { t0, t1, to, ease, mix: (p) => `${before}${A.sayNumber(A.lerp(from, to, p), thing.now.format ?? (p >= 1 ? undefined : places))}${after}` });
    });
  };
  /** Two things change places, each in an arc past the other. */
  api.swap = (a, b, options) => {
    if (!need(a, "swap") || !need(b, "swap")) return NOTHING;
    return plan(0.7, options, (t0, t1, ease) => {
      const [p, q] = [a.stageBox(), b.stageBox()].map((s) => [(s[0] + s[2]) / 2, (s[1] + s[3]) / 2]);
      const d = [q[0] - p[0], q[1] - p[1]];
      const high = options?.arc ?? Math.min(60, Math.hypot(...d) * 0.35);
      const len = Math.hypot(...d) || 1;
      for (const [thing, sign] of [[a, 1], [b, -1]]) {
        thing.entered = true;
        own(thing).forEach((prop, i) => {
          const from = thing.now[prop];
          const side = ((i ? -d[0] : d[1]) / len) * high * sign;
          A.track(thing, prop, { t0, t1, to: from + d[i] * sign, ease, mix: (k) => from + d[i] * sign * k + side * Math.sin(Math.PI * k) });
        });
      }
    }, ["arc"]);
  };
  /** A pause in a list of animations. */
  api.rest = (seconds = 1) => new Plan(seconds, () => {});
  /** Whatever changes a program makes by hand inside `run`, at that moment of the story. */
  api.call = (run) => new Plan(0, () => run());

  // `bars.map(growUp)` hands over the place in the list and the list as well: those are not options.
  for (const name of ["create", "write", "typeOut", "fadeIn", "fadeOut", "growFrom", "growUp", "grow", "indicate"]) {
    const run = api[name];
    api[name] = (thing, second, third) => (Array.isArray(third) && third[second] === thing ? run(thing) : run(thing, second, third));
  }
})();
