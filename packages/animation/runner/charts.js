// Axes and what is plotted on them, number lines, bars, cells and braces: made of the same things as everything else.
(() => {
  "use strict";
  const A = window.__anim;
  const { api, round } = A;

  /** Round steps between two numbers, about `count` of them. */
  const ticksOf = (from, to, count = 5) => {
    const rough = Math.abs(to - from) / count || 1;
    const power = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough - 1e-9);
    const out = [];
    for (let v = Math.ceil(Math.min(from, to) / step - 1e-9) * step; v <= Math.max(from, to) + 1e-9; v += step) out.push(Number(v.toFixed(10)));
    return out;
  };
  /** A number beside an axis; years and other numbers of four digits stand without a comma. */
  const tick = (v) => A.sayNumber(v, Math.abs(v) < 10_000 && Number.isInteger(v) ? (n) => String(n).replace("-", "−") : undefined);
  const isThing = (t) => t instanceof A.Thing;
  const known = (what, options, names) => {
    for (const key in options) {
      if (names.includes(key)) continue;
      const near = A.nearest(key, names);
      A.warn(`${what} has no option “${key}”.${near ? ` Did you mean “${near}”?` : ""} It has: ${names.join(", ")}.`);
    }
  };
  /** Puts a part into a group without moving the group. */
  const part = (group, thing) => {
    A.adopt(group, thing);
    return thing;
  };

  // --- Axes ------------------------------------------------------------------------------------------------------------------------------
  api.axes = (given = {}) => {
    const { x_range, y_range, xRange = x_range, yRange = y_range, ...options } = given;
    // `x: [0, 10]` is what the axis shows; `x: 300` is where the axes stand, as with every other thing.
    const middle = ["x", "y"].map((key) => (typeof options[key] === "number" ? options[key] : null));
    if (middle[0] !== null) delete options.x;
    if (middle[1] !== null) delete options.y;
    if (Array.isArray(options.at) && options.at.every(Number.isFinite)) {
      middle.splice(0, 2, ...options.at);
      delete options.at;
    }
    if (xRange) options.x = xRange;
    if (yRange) options.y = yRange;
    known("axes", options, ["x", "y", "w", "h", "width", "height", "at", "ticks", "grid", "labels", "xLabel", "yLabel", "numbers", "color", "size", "left", "top", "right", "bottom", "name"]);
    const { x = [0, 10], y = [0, 10], ticks = 5, grid = false, numbers = true, size = 16, color = "muted" } = options;
    const w = options.w ?? options.width ?? 520;
    const h = options.h ?? options.height ?? 300;
    const names = Array.isArray(options.labels) ? { x: options.labels[0], y: options.labels[1] } : (options.labels ?? {});
    const [xs, ys] = [x, y];
    const [x0, y0] = [(middle[0] ?? A.W / 2) - w / 2, (middle[1] ?? A.H / 2) - h / 2];
    const X = (v) => x0 + ((v - xs[0]) / (xs[1] - xs[0])) * w;
    const Y = (v) => y0 + h - ((v - ys[0]) / (ys[1] - ys[0])) * h;
    const [tx, ty] = Array.isArray(ticks) && Array.isArray(ticks[0]) ? ticks : Array.isArray(ticks) ? [ticks, ticks] : typeof ticks === "object" && ticks ? [ticks.x ?? 5, ticks.y ?? 5] : [ticks, ticks];
    const list = (t, range) => (Array.isArray(t) ? t : t === false || t === 0 ? [] : ticksOf(range[0], range[1], t));
    // The axes cross at zero where zero is in sight, else at the lowest corner.
    const zero = (range) => (Math.min(...range) <= 0 && Math.max(...range) >= 0 ? 0 : range[0]);
    const [ox, oy] = [X(zero(xs)), Y(zero(ys))];
    const lines = [];
    const words = [];
    for (const v of list(tx, xs)) {
      if (grid) lines.push(A.make("line", { from: [X(v), y0], to: [X(v), y0 + h], color: "line", thickness: 1 }, {}));
      if (numbers && !(v === 0 && zero(xs) === 0 && zero(ys) === 0 && ox > x0 + 1)) words.push(A.make("text", { text: tick(v), size, color, x: X(v), y: oy + size }, {}));
    }
    for (const v of list(ty, ys)) {
      if (grid) lines.push(A.make("line", { from: [x0, Y(v)], to: [x0 + w, Y(v)], color: "line", thickness: 1 }, {}));
      if (numbers && !(v === 0 && oy < y0 + h - 1 && zero(xs) === 0)) words.push(A.make("text", { text: tick(v), size, color, align: "right", x: ox - 9, y: Y(v) - (v === zero(ys) && oy >= y0 + h - 1 ? 6 : 0) }, {}));
    }
    const across = A.make("line", { from: [x0, oy], to: [x0 + w + 12, oy], color, thickness: 2, head: "end" }, {});
    const up = A.make("line", { from: [ox, y0 + h], to: [ox, y0 - 12], color, thickness: 2, head: "end" }, {});
    const nameX = names.x ?? options.xLabel;
    const nameY = names.y ?? options.yLabel;
    if (nameX) words.push(A.make("text", { text: nameX, size: size + 2, color: "text", align: "right", x: x0 + w + 8, y: oy - size }, {}));
    if (nameY) words.push(A.make("text", { text: nameY, size: size + 2, color: "text", align: "left", x: ox + 14, y: y0 - 6 }, {}));
    const group = api.group(...lines, across, up, ...words);
    const settle = {};
    for (const key of ["at", "left", "top", "right", "bottom", "name"]) if (options[key] !== undefined) settle[key] = options[key];
    A.settle(group, A.apply(group, settle));
    /** The place of a point of the plot, on the picture. */
    group.point = (a, b) => {
      if (a === undefined || typeof a === "string") return A.Thing.prototype.point.call(group, a);
      return [X(a) + group.now.dx, Y(b) + group.now.dy];
    };
    /** What a place on the picture means on the plot. */
    group.valueAt = (px, py) => [xs[0] + ((px - group.now.dx - x0) / w) * (xs[1] - xs[0]), ys[0] + ((y0 + h - (py - group.now.dy)) / h) * (ys[1] - ys[0])];
    group.inside = [x0, y0, x0 + w, y0 + h];

    /** The curve of a function, or a line through data; what lies outside the axes is left out. */
    const trace = (what, from, to, count) => {
      const [low, high] = [Math.min(...ys), Math.max(...ys)];
      const out = [];
      if (typeof what === "function") {
        const at = Array.from({ length: count + 1 }, (_, i) => {
          const v = from + ((to - from) * i) / count;
          return [v, Number(what(v))];
        });
        const away = (r) => !(r >= low && r <= high);
        at.forEach(([v, r], i) => {
          if (!away(r)) return out.push([X(v), Y(r), 0]);
          const near = [at[i - 1], at[i + 1]].find((n) => n && !away(n[1]));
          const edge = Number.isNaN(r) ? (near?.[1] ?? low) : A.clamp(r, low, high);
          // Where the curve leaves the axes it goes right up to their edge.
          const cut = near && Number.isFinite(r) ? near[0] + ((v - near[0]) * (edge - near[1])) / (r - near[1]) : v;
          out.push([X(cut), Y(edge), 1]);
        });
      } else {
        for (const [i, p] of (what ?? []).entries()) {
          const [a, b] = Array.isArray(p) ? p : typeof p === "number" ? [i, p] : [p.x, p.y];
          out.push([X(a), Y(b)]);
        }
      }
      return out;
    };
    const plotted = (what, given, area) => {
      const { from = xs[0], to = xs[1], samples = 120, base = zero(ys), ...rest } = given ?? {};
      const [a, b] = Array.isArray(rest.x) ? rest.x : [from, to];
      delete rest.x;
      const make = () => {
        const end = (v) => Number(typeof v === "function" ? v() : v);
        const points = trace(what, end(a), end(b), samples);
        return area && points.length ? [[points[0][0], Y(base)], ...points, [points.at(-1)[0], Y(base)]] : points;
      };
      // A curve that reads a slider is drawn again whenever it changes.
      A.reading = new Set();
      const points = make();
      const reads = A.reading.size > 0 || typeof a === "function" || typeof b === "function";
      A.reading = null;
      const thing = part(group, A.make("path", { points, closed: area || undefined, ...(area ? { fill: `${rest.color ?? "accent"}/25`, stroke: "none" } : { color: "accent", thickness: 3.5 }) }, area ? { ...rest, color: undefined } : rest));
      if (reads) thing.set("points", make);
      thing.redo = (next, seconds) => thing.to({ points: trace(next, end2(a), end2(b), samples) }, seconds);
      return thing;
    };
    const end2 = (v) => Number(typeof v === "function" ? v() : v);
    group.plot = (what, given) => plotted(what, given, false);
    group.area = (what, given) => plotted(what, given, true);
    /** A dot at a point of the plot. It follows when a function is given: `a.dot(() => [k.value, f(k.value)])`. */
    group.dot = (a, b, given) => {
      const moving = typeof a === "function";
      const o = moving ? b : A.isPlain(b) ? b : given;
      const at = () => (moving ? a() : Array.isArray(a) ? a : [a, b]);
      const start = at();
      const dot = part(group, api.dot({ x: X(start[0]), y: Y(start[1]), ...o }));
      if (moving) {
        dot.set("x", () => X(at()[0]));
        dot.set("y", () => Y(at()[1]));
        // As a curve does, it ends where the axes end.
        dot.set("drawn", () => {
          const [p, q] = at();
          const inside = (v, range) => v >= Math.min(...range) - 1e-6 && v <= Math.max(...range) + 1e-6;
          return inside(p, xs) && inside(q, ys) ? 1 : 0;
        });
      }
      return dot;
    };
    /** A line across at a height, or down at a place: `a.mark({ y: 3 })`. */
    group.mark = ({ x: a, y: b, ...rest } = {}) => {
      const v = a ?? b;
      const get = () => (typeof v === "function" ? v() : Number(v));
      const ends = () => (a !== undefined ? [[X(get()), y0 + h], [X(get()), y0]] : [[x0, Y(get())], [x0 + w, Y(get())]]);
      const line = part(group, A.make("line", { from: ends()[0], to: ends()[1], color: "muted", thickness: 2, dash: [6, 6] }, rest));
      if (typeof v === "function" || v instanceof A.Value) {
        line.set("from", () => ends()[0]);
        line.set("to", () => ends()[1]);
      }
      return line;
    };
    group.X = (v) => X(v) + group.now.dx;
    group.Y = (v) => Y(v) + group.now.dy;
    return group;
  };
  api.plot = (what, options = {}) => {
    const { axes, color, thickness, ...rest } = options;
    const on = axes ?? api.axes(rest);
    return on.plot(what, { ...(color && { color }), ...(thickness && { thickness }) });
  };

  api.numberLine = (options = {}) => {
    known("numberLine", options, ["from", "to", "step", "w", "width", "size", "color", "at", "x", "y", "left", "right", "top", "bottom", "name"]);
    const { from = 0, to = 10, size = 17, color = "muted" } = options;
    const w = options.w ?? options.width ?? 640;
    // Its place is that of the line itself, whatever stands under it.
    const [mx, my] = Array.isArray(options.at) ? options.at : [options.x, options.y];
    const x0 = (typeof mx === "number" ? mx : A.W / 2) - w / 2;
    const X = (v) => x0 + ((v - from) / (to - from)) * w;
    const y = typeof my === "number" ? my : A.H / 2;
    const parts = [A.make("line", { from: [x0 - 10, y], to: [x0 + w + 10, y], color, thickness: 2 }, {})];
    const at = options.step ? Array.from({ length: Math.floor((to - from) / options.step + 1e-6) + 1 }, (_, i) => Number((from + i * options.step).toFixed(8))) : ticksOf(from, to, 10);
    for (const v of at) {
      parts.push(A.make("line", { from: [X(v), y - 6], to: [X(v), y + 6], color, thickness: 2 }, {}));
      parts.push(A.make("text", { text: tick(v), size, color, x: X(v), y: y + 24 }, {}));
    }
    const group = api.group(...parts);
    const settle = {};
    for (const key of ["at", "left", "right", "top", "bottom", "name"]) if (options[key] !== undefined && !(key === "at" && Array.isArray(options.at))) settle[key] = options[key];
    A.settle(group, A.apply(group, settle));
    group.point = (v) => (typeof v === "number" ? [X(v) + group.now.dx, y + group.now.dy] : A.Thing.prototype.point.call(group, v));
    return group;
  };

  // --- Bars --------------------------------------------------------------------------------------------------------------------------------------
  /** Bars from numbers, or from rows with a name and a number (`x` and `y` can name the columns). `b.bars` are the bars; `b.to(values)` changes them over time. */
  api.bars = (data, options = {}) => {
    const { at, x: across, y: up, left, right, top, bottom, name: said } = options;
    // Data often comes as rows, and other libraries are told the columns by `x` and `y`: a word there is the name of one.
    const column = (word) => typeof word === "string" && word;
    const [nameKey, valueKey] = [column(across) || column(options.labels), column(up) || column(options.values)];
    const place = { at, x: column(across) ? undefined : across, y: column(up) ? undefined : up, left, right, top, bottom, name: said };
    const first = (data ?? [])[0];
    if (A.isPlain(first)) for (const key of [nameKey, valueKey]) if (key && !(key in first)) A.warn(`bars: the rows have no column “${key}”. They have: ${Object.keys(first).join(", ")}.`);
    known("bars", options, ["labels", "values", "w", "h", "width", "height", "gap", "max", "min", "color", "colors", "size", "round", "format", "at", "x", "y", "left", "right", "top", "bottom", "name"]);
    const rows = (data ?? []).map((row, i) => {
      if (typeof row === "number") return { name: Array.isArray(options.labels) ? options.labels[i] : undefined, value: row };
      if (Array.isArray(row)) return { name: row[0], value: Number(row[1]) };
      const keys = Object.keys(row);
      const number = valueKey in row ? valueKey : (keys.find((k) => typeof row[k] === "number" && k !== nameKey) ?? keys[1]);
      return { name: row[nameKey in row ? nameKey : keys.find((k) => k !== number)], value: Number(row[number]) || 0 };
    });
    const w = options.w ?? options.width ?? 640;
    const h = options.h ?? options.height ?? 280;
    const { size = 18, gap = 0.3, round: corner = 5, format } = options;
    const shown = options.values !== false;
    const most = options.max ?? Math.max(1e-9, ...rows.map((r) => r.value));
    const [x0, y0] = [(A.W - w) / 2, (A.H + h) / 2];
    const room = w / Math.max(1, rows.length);
    const tall = (v) => Math.max(1, (v / most) * h);
    const colour = (i) => options.colors?.[i % options.colors.length] ?? options.color ?? "accent";
    const [bars, names, values] = [[], [], []];
    rows.forEach((row, i) => {
      const x = x0 + room * (i + 0.5);
      const height = tall(row.value);
      const bar = A.make("rect", { w: room * (1 - gap), h: height, x, y: y0 - height / 2, round: corner, fill: colour(i) }, {});
      bar.amount = row.value;
      bars.push(bar);
      if (row.name !== undefined) names.push(A.make("text", { text: String(row.name), size, color: "muted", x, y: y0 + size, wrap: room - 6 }, {}));
      if (shown) values.push(A.make("text", { text: row.value, format, size, weight: 600, x, y: y0 - height - size * 0.8 }, {}));
    });
    // The numbers stand on their bars, also while they grow.
    values.forEach((text, i) => {
      text.set("y", () => y0 - bars[i].now.h * bars[i].now.grow - size * 0.8);
      text.set("opacity", () => (bars[i].now.shown ? Math.min(1, bars[i].now.grow * 2, bars[i].now.fade) : 0));
    });
    const base = A.make("line", { from: [x0, y0], to: [x0 + w, y0], color: "line", thickness: 2 }, {});
    const group = api.group(...bars, base, ...names, ...values);
    A.settle(group, A.apply(group, place));
    Object.assign(group, { bars, labels: names, values });
    group.change = (next, seconds = 0.9) =>
      api.together(
        ...next.slice(0, bars.length).flatMap((v, i) => {
          bars[i].amount = v;
          return [bars[i].to({ h: tall(v), y: y0 - tall(v) / 2 }, seconds), ...(values[i] ? [api.countTo(values[i], v, seconds)] : [])];
        }),
      );
    Object.defineProperty(group, "to", { value: (next, ...more) => (Array.isArray(next) ? group.change(next, ...more) : A.changeTo(group, next, ...more)) });
    return group;
  };

  // --- Cells: a row, a table or a matrix ----------------------------------------------------------------------------------------------------------
  /** Boxes with words in them: a list gives a row, a list of lists a table. `c.cell(row, column)` is one, `c.words(row, column)` its words. */
  api.cells = (data, options = {}) => {
    known("cells", options, ["size", "w", "h", "gap", "fontSize", "color", "fill", "brackets", "mono", "at", "x", "y", "left", "right", "top", "bottom", "name", "labels"]);
    const table = Array.isArray(data?.[0]) ? data : [data ?? []];
    const { size = 52, gap = 4, fontSize = 22 } = options;
    const [w, h] = [options.w ?? size, options.h ?? size];
    const columns = Math.max(...table.map((row) => row.length));
    const [x0, y0] = [A.W / 2 - ((columns - 1) * (w + gap)) / 2, A.H / 2 - ((table.length - 1) * (h + gap)) / 2];
    const rows = table.map((row, r) =>
      row.map((value, c) => A.make("rect", { w, h, x: x0 + c * (w + gap), y: y0 + r * (h + gap), round: 6, fill: options.fill ?? "surface", stroke: options.color ?? "line", thickness: 1.5 }, { label: typeof value === "number" ? A.sayNumber(value) : String(value ?? ""), labelSize: fontSize })),
    );
    const extra = [];
    if (options.brackets) {
      const [l, t, r, b] = [x0 - w / 2 - 12, y0 - h / 2 - 4, x0 + (columns - 1) * (w + gap) + w / 2 + 12, y0 + (table.length - 1) * (h + gap) + h / 2 + 4];
      for (const [x, by] of [[l, 9], [r, -9]]) extra.push(A.make("path", { points: [[x + by, t], [x, t], [x, b], [x + by, b]], color: "text", thickness: 2.5 }, {}));
    }
    (options.labels ?? []).forEach((name, c) => extra.push(A.make("text", { text: String(name), size: 16, color: "muted", x: x0 + c * (w + gap), y: y0 - h / 2 - 16 }, {})));
    const group = api.group(...rows.flat(), ...extra);
    const settle = {};
    for (const key of ["at", "x", "y", "left", "right", "top", "bottom", "name"]) if (options[key] !== undefined) settle[key] = options[key];
    A.settle(group, A.apply(group, settle));
    group.rows = rows;
    group.all = rows.flat();
    group.cell = (r, c) => {
      const one = c === undefined ? rows.flat()[r] : rows[r]?.[c];
      if (!one) A.warn(`There is no cell ${c === undefined ? r : `${r}, ${c}`}. Cells are counted from 0.`);
      return one ?? rows[0][0];
    };
    group.words = (r, c) => group.cell(r, c).labelText;
    return group;
  };

  /** A curly brace along one side of a thing, with words at its tip. */
  api.brace = (thing, options = {}, more = {}) => {
    // The side may stand by itself, as in `brace(c, "right", { text: "h" })`.
    if (typeof options === "string") options = { ...more, side: options };
    if (!isThing(thing) && !Array.isArray(thing)) return A.warn("brace needs a thing to stand along."), api.group();
    known("brace", options, ["side", "text", "label", "gap", "color", "size", "name"]);
    const { gap = 8, color = "muted", size = 20 } = options;
    const side = ["below", "bottom", "above", "top", "left", "right"].includes(options.side ?? "below") ? (options.side ?? "below") : (A.warn(`brace has no side “${options.side}”. The sides are below, above, left and right.`), "below");
    const b = Array.isArray(thing) ? [...A.pair(thing[0]), ...A.pair(thing[1])] : thing.stageBox();
    const flat = side === "below" || side === "above" || side === "top" || side === "bottom";
    const out = side === "above" || side === "top" || side === "left" ? -1 : 1;
    const [p, q, base] = flat ? [b[0], b[2], out > 0 ? b[3] + gap : b[1] - gap] : [b[1], b[3], out > 0 ? b[2] + gap : b[0] - gap];
    const mid = (p + q) / 2;
    const t = 8 * out;
    const at = (along, away) => (flat ? `${round(along)} ${round(base + away)}` : `${round(base + away)} ${round(along)}`);
    const d = `M${at(p, 0)}Q${at(p, t)} ${at(p + 10, t)}L${at(mid - 10, t)}Q${at(mid, t)} ${at(mid, t * 2)}Q${at(mid, t)} ${at(mid + 10, t)}L${at(q - 10, t)}Q${at(q, t)} ${at(q, 0)}`;
    const curve = A.make("path", { d, color, thickness: 2.5 }, {});
    const words = options.text ?? options.label;
    if (words === undefined) return curve;
    const text = isThing(words) ? words : api.text(words, { size });
    const off = 2 * Math.abs(t) + 6;
    text.place({ side: flat ? (out > 0 ? "below" : "above") : out > 0 ? "right" : "left", of: flat ? [mid, base] : [base, mid], gap: off });
    const group = api.group(curve, text);
    group.words = text;
    return group;
  };

  // --- What comes in from outside -------------------------------------------------------------------------------------------------------------------
  /** The rows of a text parted by commas, semicolons or tabs, as objects named by its first line; numbers become numbers. */
  A.rowsOf = (source) => {
    // A number as tables write them: 1234, 1,234.5, and in a table parted by semicolons 1234,5 or 1.234,5. Anything else stays text.
    const numberIn = (cell, commas) => {
      if (cell === "") return cell;
      if (Number.isFinite(Number(cell))) return Number(cell);
      if (!commas && /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(cell)) return Number(cell.replaceAll(",", ""));
      if (commas && /^[-+]?(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/.test(cell)) return Number(cell.replaceAll(".", "").replace(",", "."));
      return cell;
    };
    const text = `${String(source).replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n`;
    const first = text.split("\n")[0];
    const split = first.includes(",") ? (first.split(";").length > first.split(",").length ? ";" : ",") : first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
    const rows = [];
    let row = [];
    let cell = "";
    let quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted && c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = !quoted;
      else if (quoted || (c !== split && c !== "\n")) cell += c;
      else {
        row.push(cell.trim());
        cell = "";
        if (c === "\n") {
          rows.push(row);
          row = [];
        }
      }
    }
    const [head = [], ...body] = rows;
    return body.map((r) => Object.fromEntries(head.map((name, i) => [name, numberIn(r[i] ?? "", split === ";")])));
  };
})();
