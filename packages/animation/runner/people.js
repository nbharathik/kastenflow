// What people do with a picture: values they can change, and things they can press, drag and point at. Each has a name, is reached by
// the keyboard and is large enough for a finger. What was done is kept as a short list, so another window can do the same.
(() => {
  "use strict";
  const A = window.__anim;
  const { api, attr, clamp, round, svg } = A;

  // --- A number the picture follows ------------------------------------------------------------------------------------------------------
  A.kinds.value = { names: ["value"], start: () => ({}), box: () => [0, 0, 0, 0] };
  class Value extends A.Thing {
    constructor(value) {
      super("value");
      this.now.value = value;
      this.born = A.story.cursor;
      this.bornIn = A.story.seg;
      A.things.push(this);
    }
    get value() {
      A.reading?.add(this);
      if (A.mode === "draw") A.readNow = true;
      return this.now.value;
    }
    set value(v) {
      if (A.person) A.byPerson(this, "value", v);
      else this.set("value", v);
    }
    set(prop, v) {
      if (arguments.length === 1) this.value = prop;
      else super.set(prop, v);
    }
    get() {
      return arguments.length ? super.get(arguments[0]) : this.value;
    }
    get to() {
      return (v, seconds, ease) => A.changeTo(this, A.isPlain(v) ? v : { value: v }, seconds, ease);
    }
    valueOf() {
      return this.value;
    }
    toString() {
      return String(this.value);
    }
    paint() {
      this.dirty = false;
    }
    // Manim's words for the same.
    get_value() {
      return this.value;
    }
    set_value(v) {
      this.value = v;
    }
  }
  A.Value = Value;
  api.value = (v = 0) => new Value(v);

  // --- What a person did -------------------------------------------------------------------------------------------------------------------
  A.newPeople = () => {
    A.log = [];
    A.targets = new Map();
    A.tray = [];
    A.person = null;
  };
  A.newPeople();

  /** A person set this value: it holds until the story itself changes it later on. */
  A.byPerson = (thing, prop, value) => {
    if (typeof value === "number" && !Number.isFinite(value)) return;
    (thing.hand ??= {})[prop] = { value, T: A.now.T, seg: A.now.seg };
    thing.held = A.person?.held === true;
    A.handled.add(thing);
    thing.put(prop, value);
    A.changed.add(thing);
  };
  A.handled = new Set();
  A.changed = new Set();
  /** What a person set, where the story has not changed it since. */
  A.handValue = (thing, prop, T, seg) => {
    const hand = thing.hand?.[prop];
    if (!hand) return undefined;
    const later = thing.tracks[prop]?.some((k) => (k.seg > hand.seg || (k.seg === hand.seg && k.t0 > hand.T)) && (k.seg < seg || (k.seg === seg && k.t0 <= T)));
    return later ? undefined : hand.value;
  };

  /** Does what a person did to a target, here and (through the list) in another window. */
  A.act = (event, told = false) => {
    const target = A.targets.get(event.on);
    if (!target || !target.act[event.kind]) return;
    const last = A.log.at(-1);
    // Of a drag only where it is now matters.
    if (last && last.on === event.on && last.kind === event.kind && event.kind === "set") A.log.pop();
    A.log.push(event);
    if (A.log.length > 2000) A.log.splice(0, 500);
    A.person = { held: event.held === true };
    const before = A.mode;
    A.mode = "react";
    A.actEnd = A.now.L;
    A.turn();
    try {
      A.theirs = true;
      target.act[event.kind](event.value, event);
    } catch (error) {
      A.fail(error);
    } finally {
      A.theirs = false;
      A.mode = before;
      A.person = null;
    }
    if (!told) A.tell?.({ type: "event", event });
    A.redraw?.();
  };

  let nextTarget = 0;
  A.forgetTargets = () => {
    nextTarget = 0;
    A.handled.clear();
    A.changed.clear();
  };
  const PRESS = new Set(["Enter", " "]);
  /** Makes `thing` something to reach: by pointer, by Tab, and by name for people who cannot see it. */
  const target = (thing, { name, role, act, keys, pointer, cursor = "pointer", kind }) => {
    const id = `t${nextTarget++}`;
    const { node } = thing;
    const said = String(name ?? thing.name ?? (thing.now.text || kind));
    node.setAttribute("role", role);
    node.setAttribute("tabindex", "0");
    node.setAttribute("aria-label", said);
    node.setAttribute("data-target", id);
    node.style.cursor = cursor;
    node.style.touchAction = "none";
    A.targets.set(id, { id, thing, name: said, kind, act });
    const send = (event, value, held) => A.act({ on: id, kind: event, value, held, at: A.now.L });
    if (keys) {
      A.real.listen.call(node, "keydown", (e) => {
        if (e.target !== node || e.ctrlKey || e.metaKey || e.altKey) return;
        if (keys(e, send)) {
          e.preventDefault();
          e.stopPropagation();
          e.taken = true;
        }
      });
    }
    pointer?.(node, send);
    return { id, send, node };
  };
  /** Room for a finger round a small thing: it is pressed, never seen. */
  const room = (thing, least = 44) => {
    const b = thing.def.box(thing);
    const [w, h] = [Math.max(least, b[2] - b[0] + 8), Math.max(least, b[3] - b[1] + 8)];
    const node = svg("rect", { x: round((b[0] + b[2] - w) / 2), y: round((b[1] + b[3] - h) / 2), width: round(w), height: round(h), fill: "transparent", "data-hit": "" });
    thing.node.insertBefore(node, thing.node.firstChild);
  };
  /** Where the pointer is, in the picture's own units. */
  A.pointOf = (e) => {
    const m = A.root.getScreenCTM();
    return m ? [(e.clientX - m.e) / m.a, (e.clientY - m.f) / m.d] : [0, 0];
  };
  const dragging = (move) => (node, send) => {
    let held = null;
    A.real.listen.call(node, "pointerdown", (e) => {
      if (e.button !== 0) return;
      held = e.pointerId;
      node.setPointerCapture(e.pointerId);
      move(A.pointOf(e), send, "down");
      e.preventDefault();
    });
    A.real.listen.call(node, "pointermove", (e) => held === e.pointerId && move(A.pointOf(e), send, "move"));
    const end = (e) => {
      if (held !== e.pointerId) return;
      held = null;
      move(A.pointOf(e), send, "up");
    };
    A.real.listen.call(node, "pointerup", end);
    A.real.listen.call(node, "pointercancel", end);
  };

  api.onClick = (thing, run, options = {}) => {
    if (!(thing instanceof A.Thing) || typeof run !== "function") return A.warn("onClick needs a thing and what to do: onClick(ball, () => play(indicate(ball)))."), thing;
    room(thing);
    const { send, node } = target(thing, { name: options.name, role: "button", kind: "button", act: { click: () => run(thing) }, keys: (e, tell) => PRESS.has(e.key) && (tell("click"), true) });
    A.real.listen.call(node, "click", () => send("click"));
    return thing;
  };
  /** Tells whether the pointer (or the keyboard) is on a thing, or shows words beside it. */
  api.hover = (thing, run, options = {}) => {
    if (!(thing instanceof A.Thing)) return A.warn("hover needs a thing."), thing;
    let on = run;
    if (typeof run === "string") {
      const words = api.text(run, { size: 18, ...api.above(thing, 12) });
      const b = words.box();
      const back = api.rect({ w: b[2] - b[0] + 24, h: b[3] - b[1] + 12, x: words.x, y: words.y, fill: "surface", stroke: "line", thickness: 1 });
      const tip = api.group(back, words);
      tip.tracks = {};
      tip.now.shown = false;
      tip.name = "tip";
      on = (inside) => tip.set("shown", inside);
    }
    room(thing);
    const { send, node } = target(thing, { name: options.name ?? (typeof run === "string" ? run : undefined), role: "img", kind: "hover", cursor: "default", act: { hover: (inside) => on?.(inside, thing) } });
    for (const [event, inside] of [["pointerenter", true], ["pointerleave", false], ["focus", true], ["blur", false]]) A.real.listen.call(node, event, () => send("hover", inside));
    return thing;
  };

  /**
   * Lets a person drag a thing. With a function, `drag(bob, (x, y) => { angle.value = ... })`, the function says what a place means;
   * without one the thing goes along itself, within `x: [from, to]` and `y: [from, to]`.
   */
  api.drag = (thing, run, options) => {
    if (!(thing instanceof A.Thing)) return A.warn("drag needs a thing."), thing;
    if (typeof run !== "function") [options, run] = [run, null];
    options = options ?? {};
    for (const key in options) if (!["name", "x", "y", "axis", "step"].includes(key)) A.warn(`drag has no option “${key}”. It has: name, x, y, axis, step.`);
    const within = (v, range) => (Array.isArray(range) ? clamp(v, Math.min(...range), Math.max(...range)) : v);
    const move = (value) => {
      const [x, y] = value;
      if (run) return run(x, y, thing);
      const p = thing.def.points ? ["dx", "dy"] : ["x", "y"];
      const b = thing.stageBox();
      const mid = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
      if (options.axis !== "y") A.byPerson(thing, p[0], thing.now[p[0]] + within(x, options.x) - mid[0]);
      if (options.axis !== "x") A.byPerson(thing, p[1], thing.now[p[1]] + within(y, options.y) - mid[1]);
    };
    room(thing);
    let off = [0, 0];
    const stride = options.step ?? 12;
    const WAYS = { ArrowLeft: [-stride, 0], ArrowRight: [stride, 0], ArrowUp: [0, -stride], ArrowDown: [0, stride] };
    target(thing, {
      name: options.name,
      role: "slider",
      kind: "drag",
      cursor: "grab",
      act: { set: move },
      keys: (e, send) => {
        const way = WAYS[e.key];
        if (!way) return false;
        const p = thing.point();
        send("set", [p[0] + way[0], p[1] + way[1]]);
        return true;
      },
      pointer: dragging((p, send, phase) => {
        // What is held stays under the finger where it was taken; of a line, the place of the finger itself is what counts.
        if (phase === "down") off = run && thing.def.points ? [0, 0] : thing.point().map((v, i) => v - p[i]);
        send("set", [round(p[0] + off[0]), round(p[1] + off[1])], phase !== "up");
      }),
    });
    thing.node.setAttribute("aria-valuetext", "Use the arrow keys to move it");
    thing.node.setAttribute("aria-valuenow", "0");
    return thing;
  };

  // --- Sliders, switches, choices, buttons: drawn here, so they look the same everywhere and are in every picture ---------------------------
  /** What is not given a place stands in a row at the foot of the picture, side by side. */
  const inTray = (thing, options) => {
    if (["x", "y", "at", "left", "right", "top", "bottom"].some((key) => options[key] !== undefined)) return;
    A.tray.push(thing);
    const gap = 44;
    const total = A.tray.reduce((sum, t) => sum + t.box()[2] - t.box()[0], 0) + gap * (A.tray.length - 1);
    let from = A.W / 2 - total / 2;
    for (const t of A.tray) {
      const b = t.box();
      t.now.x = from + (b[2] - b[0]) / 2;
      t.now.y = A.H - 36;
      t.dirty = true;
      from += b[2] - b[0] + gap;
    }
  };
  const label = (words, options) => A.make("text", { text: words, size: 18, x: 0, y: 0, ...options }, {});
  const hold = (parent, ...children) => {
    for (const child of children) {
      if (child.tracks.shown) delete child.tracks.shown;
      child.now.shown = true;
      A.adopt(parent, child);
    }
  };
  A.kinds.control = { name: "control", names: ["w", "h", "value"], start: () => ({ w: 200, h: 44 }), box: ({ now }) => [-now.w / 2, -now.h / 2, now.w / 2, now.h / 2] };

  /** The value of a control is a value like any other: read it with `.value`, move it in the story with `.to(...)`. */
  const asValue = (control, start) => {
    const v = new Value(start);
    Object.defineProperty(control, "value", {
      get: () => v.value,
      set: (x) => {
        v.value = x;
      },
    });
    const move = control.to;
    Object.defineProperty(control, "to", { value: (x, ...more) => (A.isPlain(x) && x.value === undefined ? move(x, ...more) : v.to(A.isPlain(x) ? x.value : x, ...more)) });
    control.valueOf = () => v.value;
    control.toString = () => String(v.value);
    control.get = (prop) => (prop === undefined ? v.value : control.now[prop]);
    control.inner = v;
    return v;
  };
  const split = (options, own) => {
    const mine = {};
    const rest = {};
    for (const key in options) (own.includes(key) ? mine : rest)[key] = options[key];
    return [mine, rest];
  };

  /** A round step that gives a slider fifty places or more. */
  const fine = (range) => {
    const power = 10 ** Math.floor(Math.log10(range / 50 || 1));
    return [5, 2, 1].map((n) => n * power).find((n) => n <= range / 50 + 1e-9) ?? power;
  };
  api.slider = (name, options = {}) => {
    if (A.isPlain(name)) [name, options] = [name.name ?? name.label ?? "Value", name];
    const [mine, rest] = split(options, ["from", "to", "min", "max", "value", "step", "unit", "format", "name", "label"]);
    const [from, to] = [mine.from ?? mine.min ?? 0, mine.to ?? mine.max ?? 1];
    const step = mine.step ?? fine(Math.abs(to - from));
    const snap = (v) => clamp(Number((Math.round((v - from) / step) * step + from).toFixed(6)), Math.min(from, to), Math.max(from, to));
    const places = Math.min(4, (String(Number(step.toFixed(6))).split(".")[1] ?? "").length);
    const say = (v) => (mine.format ? A.sayNumber(v, mine.format) : A.sayNumber(v, places)) + (mine.unit ? ` ${mine.unit}` : "");
    const title = label(name, { align: "left" });
    const number = label("", { align: "left", weight: 600, color: "text" });
    const room1 = title.width + 14;
    const room2 = Math.max(A.measure(say(from), 18, 600, A.theme.font), A.measure(say(to), 18, 600, A.theme.font)) + 14;
    const track = Math.max(80, (rest.w ?? rest.width ?? 170 + room1 + room2) - room1 - room2);
    delete rest.w;
    delete rest.width;
    const w = room1 + track + room2;
    const control = A.make("control", { w }, rest);
    const left = -w / 2 + room1;
    const v = asValue(control, snap(mine.value ?? (from + to) / 2));
    const at = () => left + (track * (v.now.value - from)) / (to - from || 1);
    const rail = A.make("rect", { w: track, h: 5, x: left + track / 2, y: 0, round: 3, fill: "line" }, {});
    const done = A.make("rect", { h: 5, w: 1, y: 0, x: left, round: 3, fill: "accent" }, {});
    const knob = A.make("circle", { r: 10, y: 0, x: left, fill: "background", stroke: "accent", thickness: 3 }, {});
    title.now.x = -w / 2;
    number.now.x = left + track + 14;
    hold(control, title, rail, done, knob, number);
    control.def = { ...control.def, refresh() {
      knob.put("x", at());
      done.put("w", Math.max(0.1, at() - left));
      done.put("x", (left + at()) / 2);
      number.put("text", say(v.now.value));
      attr(control.node, "aria-valuenow", String(v.now.value));
      attr(control.node, "aria-valuetext", say(v.now.value));
    } };
    A.refresh.add(control);
    const STEPS = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageUp: 10, PageDown: -10 };
    room(control);
    target(control, {
      name,
      role: "slider",
      kind: "slider",
      act: { set: (value) => A.byPerson(v, "value", snap(Number(value))) },
      keys: (e, send) => {
        const big = Math.max(step, Math.abs(to - from) / 100);
        const goal = e.key === "Home" ? from : e.key === "End" ? to : STEPS[e.key] ? v.now.value + STEPS[e.key] * (e.shiftKey ? 10 * big : big) * Math.sign(to - from || 1) : undefined;
        if (goal === undefined || e.key.startsWith("Page")) return false;
        send("set", snap(goal));
        return true;
      },
      pointer: dragging((p, send, phase) => {
        const m = control.matrix(false);
        send("set", snap(from + (((p[0] - m[4]) / m[0] - left) / track) * (to - from)), phase !== "up");
      }),
    });
    attr(control.node, "aria-valuemin", String(Math.min(from, to)));
    attr(control.node, "aria-valuemax", String(Math.max(from, to)));
    inTray(control, rest);
    return control;
  };

  api.toggle = (name, options = {}) => {
    if (A.isPlain(name)) [name, options] = [name.name ?? name.label ?? "On", name];
    const [mine, rest] = split(options, ["value", "on", "name", "label"]);
    const title = label(name, { align: "left" });
    const w = title.width + 58;
    const control = A.make("control", { w }, rest);
    const v = asValue(control, Boolean(mine.value ?? mine.on ?? false));
    const back = A.make("rect", { w: 44, h: 24, round: 12, x: -w / 2 + 22, y: 0, fill: "line" }, {});
    const knob = A.make("circle", { r: 9, x: 0, y: 0, fill: "background", thickness: 0 }, {});
    title.now.x = -w / 2 + 58;
    hold(control, back, knob, title);
    control.def = { ...control.def, refresh() {
      back.put("fill", v.now.value ? "accent" : "muted");
      knob.put("x", -w / 2 + (v.now.value ? 32 : 12));
      attr(control.node, "aria-checked", String(Boolean(v.now.value)));
    } };
    A.refresh.add(control);
    room(control);
    const { send, node } = target(control, { name, role: "switch", kind: "toggle", act: { set: (value) => A.byPerson(v, "value", Boolean(value)) }, keys: (e, tell) => PRESS.has(e.key) && (tell("set", !v.now.value), true) });
    A.real.listen.call(node, "click", () => send("set", !v.now.value));
    inTray(control, rest);
    return control;
  };

  api.choice = (name, choices, options = {}) => {
    if (Array.isArray(name)) [name, choices, options] = ["Choice", name, choices ?? {}];
    if (A.isPlain(choices)) [choices, options] = [choices.choices ?? choices.options ?? [], choices];
    const [mine, rest] = split(options, ["value", "choices", "options", "name", "label"]);
    const names = choices.map(String);
    const widths = names.map((n) => A.measure(n, 18, 500, A.theme.font) + 28);
    const w = widths.reduce((a, b) => a + b, 0) + 6;
    const control = A.make("control", { w }, rest);
    const v = asValue(control, mine.value ?? choices[0]);
    const back = A.make("rect", { w, h: 36, x: 0, y: 0, round: 9, fill: "surface", stroke: "line", thickness: 1 }, {});
    const chosen = A.make("rect", { h: 30, w: 10, y: 0, x: 0, round: 7, fill: "accent" }, {});
    let from = -w / 2 + 3;
    const mids = widths.map((s) => (from += s) - s / 2);
    const words = names.map((n, i) => label(n, { x: mids[i], weight: 500 }));
    hold(control, back, chosen, ...words);
    const index = () => Math.max(0, choices.indexOf(v.now.value));
    control.def = { ...control.def, refresh() {
      const i = index();
      chosen.put("x", mids[i]);
      chosen.put("w", widths[i]);
      words.forEach((t, k) => t.put("color", k === i ? A.inkOn("accent") : "text"));
      attr(control.node, "aria-valuetext", names[i]);
      attr(control.node, "aria-valuenow", String(i));
    } };
    A.refresh.add(control);
    room(control);
    const { send, node } = target(control, {
      name,
      role: "slider",
      kind: "choice",
      act: { set: (value) => choices.includes(value) && A.byPerson(v, "value", value) },
      keys: (e, tell) => {
        const by = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key];
        if (!by) return false;
        tell("set", choices[clamp(index() + by, 0, choices.length - 1)]);
        return true;
      },
    });
    A.real.listen.call(node, "click", (e) => {
      const m = control.matrix(false);
      const x = (A.pointOf(e)[0] - m[4]) / m[0];
      const i = mids.findIndex((mid, k) => Math.abs(x - mid) <= widths[k] / 2);
      if (i >= 0) send("set", choices[i]);
    });
    attr(control.node, "aria-valuemin", "0");
    attr(control.node, "aria-valuemax", String(choices.length - 1));
    inTray(control, rest);
    return control;
  };

  api.button = (name, run, options = {}) => {
    if (A.isPlain(run)) [options, run] = [run, run.onClick ?? run.run];
    const [, rest] = split(options, ["onClick", "run"]);
    const w = A.measure(String(name), 18, 550, A.theme.font) + 36;
    const control = A.make("control", { w }, rest);
    hold(control, A.make("rect", { w, h: 36, x: 0, y: 0, round: 9, fill: "surface", stroke: "line", thickness: 1.5 }, {}), label(String(name), { weight: 550 }));
    room(control);
    const { send, node } = target(control, { name, role: "button", kind: "button", act: { click: () => run?.() }, keys: (e, tell) => PRESS.has(e.key) && (tell("click"), true) });
    A.real.listen.call(node, "click", () => send("click"));
    inTray(control, rest);
    return control;
  };
  A.refresh = new Set();
})();
