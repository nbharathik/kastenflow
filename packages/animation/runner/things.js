// Things: what a picture is made of. A thing keeps the values it has now (`now`), the changes the story makes to them (`tracks`,
// each from one moment to another) and draws itself from the values alone. So any moment can be drawn at any time.
(() => {
  "use strict";
  const A = window.__anim;
  const { attr, clamp, round, svg } = A;

  A.kinds = {};
  A.things = [];
  A.lives = new Set();
  /** What runs now: `build` while the program is read, `draw` for a moment, `react` for what a person did. */
  A.mode = "build";

  /** Other words for the options, so that what is known from elsewhere works. */
  const WORDS = {
    colour: "color", radius: "r", width: "w", height: "h", strokeWidth: "thickness", stroke_width: "thickness", lineWidth: "thickness", weight: "weight", fontSize: "size", font_size: "size", fontWeight: "weight",
    background: "fill", backgroundColor: "fill", fillColor: "fill", fill_color: "fill", strokeColor: "stroke", stroke_color: "stroke", rotation: "rotate", angle: "rotate", alpha: "opacity", cx: "x", cy: "y",
    corner: "round", cornerRadius: "round", radiusX: "rx", radiusY: "ry", content: "text", position: "at", pos: "at", center: "at", start: "from", end: "to", lineDash: "dash", dashed: "dash", textAlign: "align", anchor: "align", maxWidth: "wrap", bold: "weight",
  };
  const COMMON = ["x", "y", "left", "right", "top", "bottom", "at", "color", "fill", "stroke", "thickness", "dash", "opacity", "scale", "rotate", "label", "labelSize", "name", "pivot"];
  const PLACES = new Set(["x", "y", "left", "right", "top", "bottom", "at"]);
  const COLOURS = new Set(["color", "fill", "stroke"]);
  A.COLOURS = COLOURS;
  A.PLACES = PLACES;

  const lerp = (a, b, p) => {
    if (typeof a === "number" && typeof b === "number") return a + (b - a) * p;
    if (Array.isArray(a) && Array.isArray(b) && a.length === b.length) return a.map((v, i) => lerp(v, b[i], p));
    return p < 0.5 ? a : b;
  };
  A.lerp = lerp;

  /** Where a list of changes has brought a value at story time `T` in the step `seg`. */
  A.valueAt = (list, T, seg) => {
    let i = list.length - 1;
    while (i >= 0 && (list[i].seg > seg || (list[i].seg === seg && list[i].t0 > T))) i--;
    if (i < 0) return list[0].from;
    const k = list[i];
    if (T >= k.t1 || k.seg < seg) return k.mix ? k.mix(k.ease(1)) : k.back ? k.from : k.to;
    const p = k.ease((T - k.t0) / (k.t1 - k.t0));
    return k.mix ? k.mix(p) : lerp(k.from, k.to, p);
  };

  let count = 0;
  A.forgetThings = () => {
    A.things = [];
    A.lives.clear();
    count = 0;
  };

  class Thing {
    constructor(kind) {
      this.kind = kind;
      this.def = A.kinds[kind];
      this.id = ++count;
      this.line = A.lineNow();
      this.now = { dx: 0, dy: 0, scale: 1, rotate: 0, opacity: 1, shown: true, fade: 1, drawn: 1, typed: 1, grow: 1, pulse: 0, morph: 1 };
      this.tracks = {};
      this.acts = null;
      this.touched = null;
      this.live = null;
      this.children = [];
      this.parent = null;
      this.dirty = true;
      this.node = svg("g");
      this.node.__thing = this;
    }

    get(prop) {
      return this.now[prop];
    }

    /** Sets a value from this moment on: as the story is written, on a click, or (while drawing) for this moment alone. */
    set(prop, value) {
      if (typeof value === "function" && prop !== "format") {
        (this.live ??= {})[prop] = value;
        A.lives.add(this);
        return;
      }
      if (A.mode === "draw") {
        this.touched ??= {};
        if (!(prop in this.touched)) this.touched[prop] = this.now[prop];
        this.put(prop, value);
      } else if (A.mode === "react") {
        A.track(this, prop, { t0: A.now.L, t1: A.now.L, to: value });
      } else if (this.tracks[prop] || A.story.cursor > this.born || A.story.seg > this.bornIn) {
        A.track(this, prop, { t0: A.story.cursor, t1: A.story.cursor, to: value });
      } else this.now[prop] = value;
    }

    put(prop, value) {
      if (this.now[prop] === value) return;
      this.now[prop] = value;
      this.dirty = true;
      // Words on a shape take the colour that reads on it.
      if (this.labelText) this.labelText.dirty = true;
    }

    /** Its box in the coordinates around it: `[left, top, right, bottom]`. */
    box() {
      const own = this.def.box(this);
      const m = this.matrix(false);
      const corners = [[own[0], own[1]], [own[2], own[1]], [own[2], own[3]], [own[0], own[3]]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      const xs = corners.map((c) => c[0]);
      const ys = corners.map((c) => c[1]);
      return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }

    /** Its box on the stage, whatever it is a part of. */
    stageBox() {
      let points = [[this.box()[0], this.box()[1]], [this.box()[2], this.box()[3]]];
      for (let up = this.parent; up; up = up.parent) {
        const m = up.matrix(false);
        points = points.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
      }
      const [[a, b], [c, d]] = points;
      return [Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d)];
    }

    matrix(drawing) {
      const n = this.now;
      const s = n.scale * (drawing ? 1 + 0.16 * n.pulse : 1);
      const r = (n.rotate * Math.PI) / 180;
      const [c, k] = [Math.cos(r) * s, Math.sin(r) * s];
      let px = 0;
      let py = 0;
      let tx = n.x;
      let ty = n.y;
      if (this.def.points) {
        if (s !== 1 || r !== 0) {
          const own = n.pivot ?? null;
          const b = own ? null : this.def.box(this);
          [px, py] = own ?? [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
        }
        tx = px + n.dx;
        ty = py + n.dy;
      } else if (n.pivot) {
        [px, py] = n.pivot;
        tx += px;
        ty += py;
      }
      return [c, k, -k, c, tx - c * px + k * py, ty - k * px - c * py];
    }

    paint() {
      const n = this.now;
      const opacity = n.opacity * n.fade;
      const hidden = !n.shown || opacity <= 0.001 || n.drawn <= 0.0001 || n.grow <= 0.0001 || n.typed <= 0.0001;
      attr(this.node, "display", hidden ? "none" : null);
      this.dirty = false;
      if (hidden) return;
      let transform = "";
      const m = this.matrix(true);
      if (m[0] !== 1 || m[1] !== 0) transform = `matrix(${m.map((v) => Math.round(v * 1e4) / 1e4).join(" ")})`;
      else if (m[4] || m[5]) transform = `translate(${round(m[4])} ${round(m[5])})`;
      if (n.grow !== 1 && this.growFrom) {
        const [ax, ay] = this.growFrom.point();
        const across = this.growFrom.across ? n.grow : 1;
        const down = this.growFrom.down ? n.grow : 1;
        transform += `translate(${round(ax)} ${round(ay)}) scale(${round(across * 1000) / 1000} ${round(down * 1000) / 1000}) translate(${round(-ax)} ${round(-ay)})`;
      }
      attr(this.node, "transform", transform || null);
      attr(this.node, "opacity", opacity < 0.999 ? round(opacity) : null);
      this.def.paint?.(this);
    }

    // --- What a program calls on a thing ---
    /** Changes it over time: `play(c.to({ r: 120 }))`. For a line it is also where it ends: `rod.to = [x, y]`. */
    get to() {
      return (values, seconds, ease) => A.changeTo(this, values, seconds, ease);
    }
    /** Manim's way to say it: `play(c.animate.shift(100, 0))`. */
    get animate() {
      const by = (x, y = 0) => this.to({ x: this.x + x, y: this.y + y });
      const go = (...place) => this.to({ at: A.pair(...place) });
      return { shift: by, moveBy: by, moveTo: go, move_to: go, scale: (k) => this.to({ scale: this.now.scale * k }), set: (values) => this.to(values) };
    }
    set to(end) {
      this.set("to", end);
    }
    /** Changes it at once. */
    setAll(values) {
      A.apply(this, values);
      return this;
    }
    moveBy(x, y) {
      const p = this.def.points ? ["dx", "dy"] : ["x", "y"];
      this.set(p[0], this.now[p[0]] + x);
      this.set(p[1], this.now[p[1]] + y);
      return this;
    }
    /** To a place on the picture, whatever it is a part of. */
    moveTo(x, y) {
      const p = A.within(this.parent, A.pair(x, y));
      const b = this.box();
      return this.moveBy(p[0] - (b[0] + b[2]) / 2, p[1] - (b[1] + b[3]) / 2);
    }
    place(where) {
      return this.moveTo(...A.placeOf(where, this));
    }
    /** A point of it on the stage: `top`, `bottom left`, `center`, ... */
    point(side = "center") {
      const b = this.stageBox();
      const x = /left/.test(side) ? b[0] : /right/.test(side) ? b[2] : (b[0] + b[2]) / 2;
      const y = /top/.test(side) ? b[1] : /bottom/.test(side) ? b[3] : (b[1] + b[3]) / 2;
      return [x, y];
    }
    add(...things) {
      for (const thing of things.flat(4)) if (thing instanceof Thing) A.adopt(this, thing);
      return this;
    }
    toFront() {
      this.node.parentNode?.appendChild(this.node);
      return this;
    }
    toBack() {
      this.node.parentNode?.prepend(this.node);
      return this;
    }
    remove() {
      this.set("shown", false);
      return this;
    }
    hide() {
      return this.remove();
    }
    show() {
      this.set("shown", true);
      return this;
    }
    get width() {
      const b = this.box();
      return b[2] - b[0];
    }
    set width(v) {
      this.set("w", v);
    }
    get height() {
      const b = this.box();
      return b[3] - b[1];
    }
    set height(v) {
      this.set("h", v);
    }
  }
  A.Thing = Thing;
  // The words of other tools for the same.
  Thing.prototype.shift = Thing.prototype.moveBy;
  Thing.prototype.move_to = Thing.prototype.moveTo;

  const centre = (i) => ({
    get() {
      if (!this.def.points) return this.now[i ? "y" : "x"];
      const b = this.box();
      return (b[i] + b[i + 2]) / 2;
    },
    set(v) {
      if (typeof v === "function") return this.set(i ? "y" : "x", v);
      if (!this.def.points) return this.set(i ? "y" : "x", v);
      const b = this.box();
      this.set(i ? "dy" : "dx", this.now[i ? "dy" : "dx"] + v - (b[i] + b[i + 2]) / 2);
    },
  });
  const edge = (i) => ({
    get() {
      return this.box()[i];
    },
    set(v) {
      const p = (i % 2 ? "y" : "x");
      const prop = this.def.points ? `d${p}` : p;
      this.set(prop, this.now[prop] + v - this.box()[i]);
    },
  });
  Object.defineProperties(Thing.prototype, { x: centre(0), y: centre(1), left: edge(0), top: edge(1), right: edge(2), bottom: edge(3) });
  for (const prop of ["r", "w", "h", "rx", "ry", "color", "fill", "stroke", "thickness", "opacity", "scale", "rotate", "text", "size", "weight", "from", "round", "points", "d", "dash", "tex", "curve", "head", "a", "b", "wrap", "pivot"]) {
    Object.defineProperty(Thing.prototype, prop, {
      get() {
        return this.now[prop];
      },
      set(v) {
        this.set(prop, v);
      },
    });
  }

  // The ends of a line one number at a time.
  for (const [prop, end, i] of [["x1", "from", 0], ["y1", "from", 1], ["x2", "to", 0], ["y2", "to", 1]]) {
    Object.defineProperty(Thing.prototype, prop, {
      get() {
        return A.pair(this.now[end])?.[i];
      },
      set(v) {
        const now = [...A.pair(this.now[end])];
        now[i] = v;
        this.set(end, now);
      },
    });
  }

  A.pair = (x, y) => (x instanceof Thing ? x.point("center") : Array.isArray(x) ? x : x !== null && typeof x === "object" ? [x.x, x.y] : [x, y]);

  /** A place on the picture as the parts of `group` count it: a group that was moved or turned has moved what is in it. */
  A.within = (group, [x, y]) => {
    if (!group) return [x, y];
    const [a, b] = A.within(group.parent, [x, y]);
    const m = group.matrix(false);
    const det = m[0] * m[3] - m[1] * m[2] || 1;
    const [u, v] = [a - m[4], b - m[5]];
    return [(m[3] * u - m[2] * v) / det, (m[0] * v - m[1] * u) / det];
  };
  /** Makes `child` a part of `parent`; it keeps its place. */
  A.adopt = (parent, child) => {
    const from = child.parent ? child.parent.children : null;
    if (from) from.splice(from.indexOf(child), 1);
    child.parent = parent;
    parent.children.push(child);
    parent.node.appendChild(child.node);
    parent.dirty = true;
  };

  /** The name an option is kept under for this kind, or nothing (and a word about it) when there is none. */
  A.optionOf = (def, key, kind) => {
    const known = [...COMMON, ...(def.names ?? [])];
    if (known.includes(key)) return key;
    const word = WORDS[key];
    if (word && known.includes(word)) return word;
    if (key === "r" && known.includes("round")) return "round";
    if (key === "seconds" || key === "ease") return null;
    const near = A.nearest(key, [...known, ...Object.keys(WORDS)]);
    A.warn(`${kind} has no option “${key}”.${near ? ` Did you mean “${WORDS[near] ?? near}”?` : ""} It has: ${(def.names ?? []).concat(COMMON).join(", ")}.`);
    return null;
  };

  A.apply = (thing, options) => {
    const late = [];
    for (const key in options) {
      if (options[key] === undefined) continue;
      const prop = A.optionOf(thing.def, key, thing.def.name ?? thing.kind);
      if (!prop) continue;
      let value = options[key];
      if (prop === "weight" && value === true) value = 700;
      if (prop === "dash" && value === true) value = [6, 7];
      if (prop === "name") thing.name = value;
      else if (prop === "label") thing.pendingLabel = value;
      else if (PLACES.has(prop)) late.push([prop, value]);
      else if (typeof value === "number" && !Number.isFinite(value)) A.warn(`${thing.kind}: “${key}” is not a number.`);
      else thing.set(prop, value);
    }
    return late;
  };
  A.settle = (thing, late) => {
    for (const [prop, value] of late.sort((a, b) => (a[0] === "at" ? -1 : b[0] === "at" ? 1 : 0))) {
      if (prop === "at") thing.place(value);
      else if (typeof value === "number" && !Number.isFinite(value)) A.warn(`${thing.kind}: “${prop}” is not a number.`);
      else thing[prop] = value;
    }
  };

  /** Makes a thing of a kind from the values that are the kind's own and the options a person gave. */
  A.make = (kind, own, options = {}) => {
    const def = A.kinds[kind];
    if (options !== null && typeof options !== "object") {
      A.warn(`${kind} takes its options in braces: ${kind}({ x: 480, y: 270 }).`);
      options = {};
    }
    const thing = new Thing(kind);
    thing.born = A.story.cursor;
    thing.bornIn = A.story.seg;
    Object.assign(thing.now, def.start?.() ?? {}, own);
    if (!def.points) thing.now.x ??= A.W / 2, (thing.now.y ??= A.H / 2);
    const late = A.apply(thing, options);
    def.made?.(thing);
    A.settle(thing, late);
    if (A.mode !== "draw") {
      A.things.push(thing);
      A.root.appendChild(thing.node);
      if (A.mode === "react") A.track(thing, "shown", { t0: A.now.L, t1: A.now.L, from: false, to: true });
      else if (thing.born > 0 || thing.bornIn > 0) A.track(thing, "shown", { t0: thing.born, t1: thing.born, from: false, to: true });
    }
    if (thing.pendingLabel !== undefined) {
      const words = thing.pendingLabel;
      delete thing.pendingLabel;
      const text = words instanceof Thing ? words : A.api.text(words, { size: thing.now.labelSize ?? 20, weight: 550 });
      text.now.x = 0;
      text.now.y = 0;
      text.inkFrom = words instanceof Thing ? null : thing;
      if (text.tracks.shown) delete text.tracks.shown;
      text.now.shown = true;
      A.adopt(thing, text);
      thing.labelText = text;
    }
    return thing;
  };

  // --- Paint ------------------------------------------------------------------------------------------------------------------------
  /** The colours a closed or an open shape is painted with, from the few it was given. */
  A.paints = (n, closed) => {
    const plain = n.fill === undefined && n.stroke === undefined;
    const main = n.color ?? (closed && plain ? "accent" : "text");
    const fill = n.fill !== undefined ? A.rgba(n.fill) : closed && (n.color !== undefined || plain) ? A.soft(main) : null;
    const stroke = n.stroke !== undefined ? A.rgba(n.stroke) : closed && n.fill !== undefined && n.color === undefined ? null : A.rgba(main);
    return [fill, stroke];
  };
  A.soft = (colour, part = 0.16) => {
    const c = A.rgba(colour);
    return c && [c[0], c[1], c[2], c[3] * part];
  };

  const setPaint = (node, name, colour, part = 1) => {
    attr(node, name, colour ? A.hex(colour) : "none");
    const solid = colour ? round(colour[3] * part) : 1;
    attr(node, `${name}-opacity`, colour && solid < 1 ? solid : null);
  };
  A.setPaint = setPaint;

  /** Draws an outline into `node`, as much of it as `drawn` says: first the line, then what fills it. */
  A.paintPath = (node, d, n, closed, drawn = n.drawn) => {
    const [fill, stroke] = A.paints(n, closed);
    attr(node, "d", d);
    const flash = n.pulse > 0 ? n.pulse * 0.6 : 0;
    const line = stroke && flash ? A.mixColour(stroke, "warn", flash) : stroke;
    setPaint(node, "fill", fill, stroke ? clamp(drawn * 2 - 1) : drawn);
    setPaint(node, "stroke", line);
    attr(node, "stroke-width", stroke ? n.thickness : null);
    attr(node, "stroke-linejoin", stroke ? "round" : null);
    attr(node, "stroke-linecap", stroke && !closed ? "round" : null);
    if (drawn < 1 && stroke && !n.dash) {
      attr(node, "pathLength", 1);
      attr(node, "stroke-dasharray", `${Math.round(drawn * 1e4) / 1e4} 2`);
      if (closed) attr(node, "stroke-linecap", "butt");
    } else {
      attr(node, "pathLength", null);
      attr(node, "stroke-dasharray", n.dash && stroke ? (Array.isArray(n.dash) ? n.dash.join(" ") : n.dash) : null);
      if (n.dash) attr(node, "stroke-opacity", drawn < 1 ? round(drawn) : null);
    }
  };

  /** An outline in the coordinates of the stage, for changing one shape into another. */
  A.outlineOnStage = (thing) => {
    const d = thing.def.outline?.(thing);
    if (!d) return null;
    let points = A.sample(d);
    for (let up = thing; up; up = up.parent) {
      const m = up.matrix(false);
      points = points.map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
    }
    return points;
  };
})();
