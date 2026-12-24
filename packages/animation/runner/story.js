// The story: what happens, written down once and in order. `play` puts changes on a time line, `wait` leaves a pause and `step`
// marks where the presenter goes on. Nothing runs while it is written; a moment is drawn from the time line whenever it is asked for.
(() => {
  "use strict";
  const A = window.__anim;
  const { api } = A;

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
  Object.assign(A, { timing, TIME_WORDS, NO_OPTIONS });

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
})();
