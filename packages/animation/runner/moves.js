// What things can do in the story: be drawn, written, faded in, moved, turned into another. Each makes a plan that `play` writes down.
(() => {
  "use strict";
  const A = window.__anim;
  const { api, clamp, Plan, timing, TIME_WORDS, NO_OPTIONS } = A;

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

  /** The signs two formulas share, in their order: the place of each in the one and in the other. */
  const shared = (a, b) => {
    const table = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
    const same = (i, k) => a[i].d === b[k].d && !a[i].window && !b[k].window;
    for (let i = a.length - 1; i >= 0; i--) for (let k = b.length - 1; k >= 0; k--) table[i][k] = same(i, k) ? table[i + 1][k + 1] + 1 : Math.max(table[i + 1][k], table[i][k + 1]);
    const pairs = [];
    for (let i = 0, k = 0; i < a.length && k < b.length; ) {
      if (same(i, k)) pairs.push([i++, k++]);
      else if (table[i + 1][k] >= table[i][k + 1]) i++;
      else k++;
    }
    return pairs;
  };
  /** One formula into another, sign by sign. */
  const rewrite = (a, b, t0, t1, ease) => {
    const [f, g] = [A.tex.get(a.now.tex), A.tex.get(b.now.tex)];
    const [ka, kb] = [a.now.size / 1000, b.now.size / 1000];
    const place = ([x, y]) => {
      const m = a.matrix(false);
      let p = [x * ka - (f.w * a.now.size) / 2, y * ka - (f.h * a.now.size) / 2];
      p = [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
      for (let up = a.parent; up; up = up.parent) {
        const n = up.matrix(false);
        p = [n[0] * p[0] + n[2] * p[1] + n[4], n[1] * p[0] + n[3] * p[1] + n[5]];
      }
      const q = A.within(b, p);
      return [(q[0] + (g.w * b.now.size) / 2) / kb, (q[1] + (g.h * b.now.size) / 2) / kb];
    };
    const pairs = shared(f.parts, g.parts);
    b.cameFrom = {};
    for (const [i, k] of pairs) b.cameFrom[k] = { at: place(f.parts[i].at ?? [0, 0]), scale: ((f.parts[i].scale ?? 1) * ka * a.now.scale) / (kb * b.now.scale) };
    a.wentTo = new Set(pairs.map(([i]) => i));
    A.track(a, "went", { t0, t1, from: 0, to: 1, ease });
    A.track(b, "came", { t0, t1, from: 0, to: 1, ease });
    const from = a.now.color;
    if (from !== b.now.color) A.track(b, "color", { t0, t1, from, to: b.now.color, ease, mix: ((to) => (p) => (p >= 1 ? to : A.mixColour(from, to, p)))(b.now.color) });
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
      if (a.kind === "formula" && b.kind === "formula" && A.tex.get(a.now.tex) && A.tex.get(b.now.tex)) return rewrite(a, b, t0, t1, ease);
      const shift = [(boxB[0] + boxB[2] - boxA[0] - boxA[2]) / 2, (boxB[1] + boxB[3] - boxA[1] - boxA[3]) / 2];
      const [ax, ay] = own(a);
      const [bx, by] = own(b);
      A.track(a, ax, { t0, t1, to: a.now[ax] + shift[0], ease });
      A.track(a, ay, { t0, t1, to: a.now[ay] + shift[1], ease });
      A.track(b, bx, { t0, t1, from: b.now[bx] - shift[0], to: b.now[bx], ease });
      A.track(b, by, { t0, t1, from: b.now[by] - shift[1], to: b.now[by], ease });
      // The one has nearly left before the other comes: two of them over each other cannot be read.
      A.track(a, "fade", { t0, t1: A.lerp(t0, t1, 0.5), to: 0, ease });
      A.track(b, "fade", { t0: A.lerp(t0, t1, 0.4), t1, from: 0, to: 1, ease });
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
