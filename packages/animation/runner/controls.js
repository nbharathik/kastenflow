// The controls a picture can have: sliders, switches, choices and buttons. They are drawn here, so they look the same everywhere and
// are in every picture.
(() => {
  "use strict";
  const A = window.__anim;
  const { api, attr, clamp } = A;
  const { target, room, dragging, PRESS } = A.reach;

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
    const v = new A.Value(start);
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
})();
