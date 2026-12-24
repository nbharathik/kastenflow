// The shapes. Every closed shape is placed by its centre; a line, an arrow, a path and a polygon stand where their points are.
(() => {
  "use strict";
  const A = window.__anim;
  const { attr, clamp, polyline, round, svg } = A;
  const api = (A.api = {});

  const pathOf = (thing) => (thing.shape ??= thing.node.insertBefore(svg("path"), thing.node.firstChild));

  /** A kind that is one outline. `outline` gives it from the thing's values, round the centre or in its own points. */
  const shape = (kind, def) => {
    A.kinds[kind] = {
      closed: true,
      paint(thing) {
        const n = thing.now;
        const d = def.outline(thing);
        if (n.morph < 1 && thing.morphFrom) {
          const own = polyline(thing.morphPoints(n.morph), def.closed !== false);
          A.paintPath(pathOf(thing), own, { ...n, ...thing.morphPaint(n.morph) }, def.closed !== false, 1);
          return;
        }
        A.paintPath(pathOf(thing), d, n, typeof def.closed === "function" ? def.closed(thing) : def.closed !== false);
      },
      ...def,
    };
  };

  const oval = (rx, ry) => `M${round(-rx)} 0A${round(rx)} ${round(ry)} 0 1 1 ${round(rx)} 0A${round(rx)} ${round(ry)} 0 1 1 ${round(-rx)} 0Z`;
  shape("circle", {
    names: ["r"],
    start: () => ({ r: 40, thickness: 3 }),
    outline: ({ now }) => oval(Math.max(0, now.r), Math.max(0, now.r)),
    box: ({ now }) => [-now.r, -now.r, now.r, now.r],
  });
  shape("ellipse", {
    names: ["rx", "ry"],
    start: () => ({ rx: 60, ry: 40, thickness: 3 }),
    outline: ({ now }) => oval(Math.max(0, now.rx), Math.max(0, now.ry)),
    box: ({ now }) => [-now.rx, -now.ry, now.rx, now.ry],
  });
  shape("rect", {
    names: ["w", "h", "round"],
    start: () => ({ w: 120, h: 80, round: 8, thickness: 3 }),
    outline: ({ now }) => {
      const [x, y] = [Math.max(0, now.w) / 2, Math.max(0, now.h) / 2];
      const r = clamp(now.round, 0, Math.min(x, y));
      const [X, Y, R] = [round(x), round(y), round(r)];
      if (r < 0.1) return `M${-X} ${-Y}H${X}V${Y}H${-X}Z`;
      return `M${round(-x + r)} ${-Y}H${round(x - r)}A${R} ${R} 0 0 1 ${X} ${round(-y + r)}V${round(y - r)}A${R} ${R} 0 0 1 ${round(x - r)} ${Y}H${round(-x + r)}A${R} ${R} 0 0 1 ${-X} ${round(y - r)}V${round(-y + r)}A${R} ${R} 0 0 1 ${round(-x + r)} ${-Y}Z`;
    },
    box: ({ now }) => [-now.w / 2, -now.h / 2, now.w / 2, now.h / 2],
  });
  // Angles are in degrees, from the right and against the clock, as in mathematics.
  shape("arc", {
    names: ["r", "a", "b", "slice"],
    start: () => ({ r: 40, a: 0, b: 90, slice: false, thickness: 3 }),
    closed: ({ now }) => now.slice,
    outline: ({ now: { r, a, b, slice } }) => {
      const at = (deg) => `${round(r * Math.cos((deg * Math.PI) / 180))} ${round(-r * Math.sin((deg * Math.PI) / 180))}`;
      const span = clamp(b - a, -359.99, 359.99);
      const half = a + span / 2;
      const sweep = span > 0 ? 0 : 1;
      return `M${slice ? `0 0L` : ""}${at(a)}A${r} ${r} 0 0 ${sweep} ${at(half)}A${r} ${r} 0 0 ${sweep} ${at(a + span)}${slice ? "Z" : ""}`;
    },
    box: ({ now }) => [-now.r, -now.r, now.r, now.r],
  });

  const boxOfPoints = (points) => {
    if (!points.length) return [0, 0, 0, 0];
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  A.boxOfPoints = boxOfPoints;
  const clean = (points) => (points ?? []).map((p) => (Array.isArray(p) ? p : [p.x, p.y])).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));

  shape("path", {
    names: ["points", "d", "smooth", "closed"],
    points: true,
    start: () => ({ thickness: 3 }),
    closed: ({ now }) => (now.closed ?? (now.fill !== undefined && now.fill !== "none")) || /z\s*$/i.test(now.d ?? ""),
    outline: ({ now }) => now.d ?? (now.smooth ? A.curve : polyline)(clean(now.points), now.closed) ?? "",
    box(thing) {
      const n = thing.now;
      if (!n.d) return boxOfPoints(clean(n.points));
      if (thing.boxed?.[0] !== n.d) thing.boxed = [n.d, boxOfPoints(A.sample(n.d, 64))];
      return thing.boxed[1];
    },
  });
  shape("polygon", {
    names: ["points", "closed"],
    points: true,
    start: () => ({ points: [], thickness: 3 }),
    outline: ({ now }) => polyline(clean(now.points), true),
    box: ({ now }) => boxOfPoints(clean(now.points)),
  });

  // --- Lines and arrows, which can join things and follow them ---
  /** Where the line from the middle of `thing` towards `to` leaves it. */
  const edgeOf = (thing, to, gap) => {
    const b = thing.stageBox();
    const [cx, cy] = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
    const [dx, dy] = [to[0] - cx, to[1] - cy];
    const far = Math.hypot(dx, dy) || 1;
    const [hw, hh] = [(b[2] - b[0]) / 2, (b[3] - b[1]) / 2];
    const reach = thing.kind === "circle" || thing.kind === "ellipse" ? 1 / Math.hypot(dx / far / (hw || 1), dy / far / (hh || 1)) : Math.min(hw / Math.abs(dx / far || 1e-9), hh / Math.abs(dy / far || 1e-9));
    const out = Math.min(reach + gap, far);
    return [cx + (dx / far) * out, cy + (dy / far) * out];
  };
  const isThing = (value) => value instanceof A.Thing;
  /** What a line holds on to: when that has become another thing, the other. */
  const held = (end) => {
    let one = end;
    for (let i = 0; i < 20 && isThing(one) && one.gone && !one.now.shown; i++) one = one.gone;
    return one;
  };
  const ends = (thing) => {
    const gap = thing.now.gap ?? (thing.now.head === "none" || !thing.now.head ? 0 : 6);
    const [from, to] = [held(thing.now.from), held(thing.now.to)];
    const mid = (end) => (isThing(end) ? end.point("center") : A.pair(end) ?? [0, 0]);
    const [p, q] = [mid(from), mid(to)];
    return [isThing(from) ? edgeOf(from, q, gap) : p, isThing(to) ? edgeOf(to, p, gap) : q];
  };
  const bend = (p, q, curve) => [(p[0] + q[0]) / 2 + (q[1] - p[1]) * curve, (p[1] + q[1]) / 2 - (q[0] - p[0]) * curve];
  const lineOutline = (thing, part = 1) => {
    const [p, q] = ends(thing);
    const { curve } = thing.now;
    if (!curve) return `M${round(p[0])} ${round(p[1])}L${round(p[0] + (q[0] - p[0]) * part)} ${round(p[1] + (q[1] - p[1]) * part)}`;
    const c = bend(p, q, curve);
    const c1 = [p[0] + (c[0] - p[0]) * part, p[1] + (c[1] - p[1]) * part];
    const e = [(1 - part) ** 2 * p[0] + 2 * (1 - part) * part * c[0] + part ** 2 * q[0], (1 - part) ** 2 * p[1] + 2 * (1 - part) * part * c[1] + part ** 2 * q[1]];
    return `M${round(p[0])} ${round(p[1])}Q${round(c1[0])} ${round(c1[1])} ${round(e[0])} ${round(e[1])}`;
  };
  A.kinds.line = {
    names: ["from", "to", "x1", "y1", "x2", "y2", "curve", "head", "gap"],
    points: true,
    closed: false,
    start: () => ({ from: [0, 0], to: [100, 0], thickness: 3, curve: 0, head: "none" }),
    made(thing) {
      const n = thing.now;
      if (n.x1 !== undefined || n.y1 !== undefined) n.from = [n.x1 ?? 0, n.y1 ?? 0];
      if (n.x2 !== undefined || n.y2 !== undefined) n.to = [n.x2 ?? 0, n.y2 ?? 0];
      for (const end of ["from", "to"]) if (n[end] && !isThing(n[end])) n[end] = A.pair(n[end]);
      if (isThing(n.from) || isThing(n.to)) A.followers.add(thing);
    },
    outline: (thing) => lineOutline(thing),
    box: (thing) => boxOfPoints(ends(thing)),
    paint(thing) {
      const n = thing.now;
      const node = pathOf(thing);
      if (n.morph < 1 && thing.morphFrom) return A.paintPath(node, polyline(thing.morphPoints(n.morph), false), { ...n, ...thing.morphPaint(n.morph) }, false, 1);
      A.paintPath(node, lineOutline(thing, clamp(n.drawn)), n, false, 1);
      const both = n.head === "both" || n.head === "start";
      const last = n.head === true || n.head === "end" || n.head === "both";
      const [p, q] = ends(thing);
      const c = n.curve ? bend(p, q, n.curve) : null;
      const size = 7 + n.thickness * 2.2;
      const tip = (at, back) => {
        const a = Math.atan2(at[1] - back[1], at[0] - back[0]);
        const wing = (turn) => `${round(at[0] - size * Math.cos(a + turn))} ${round(at[1] - size * Math.sin(a + turn))}`;
        return `M${wing(0.45)}L${round(at[0])} ${round(at[1])}L${wing(-0.45)}`;
      };
      const t = clamp(n.drawn);
      const now = c ? [(1 - t) ** 2 * p[0] + 2 * (1 - t) * t * c[0] + t ** 2 * q[0], (1 - t) ** 2 * p[1] + 2 * (1 - t) * t * c[1] + t ** 2 * q[1]] : [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      const from = c ? [p[0] + (c[0] - p[0]) * t, p[1] + (c[1] - p[1]) * t] : p;
      const d = (last && t > 0.05 ? tip(now, from) : "") + (both && t > 0.05 ? tip(p, c ?? q) : "");
      if (!d && !thing.tip) return;
      thing.tip ??= thing.node.insertBefore(svg("path"), thing.shape.nextSibling);
      attr(thing.tip, "display", d ? null : "none");
      A.paintPath(thing.tip, d, { ...n, dash: null }, false, 1);
    },
  };

  // --- Pictures, icons, groups ---
  A.kinds.picture = {
    names: ["w", "h", "src"],
    start: () => ({ w: 240, h: 160 }),
    box: ({ now }) => [-now.w / 2, -now.h / 2, now.w / 2, now.h / 2],
    paint(thing) {
      const n = thing.now;
      thing.shape ??= thing.node.insertBefore(svg("image", { preserveAspectRatio: "xMidYMid meet" }), thing.node.firstChild);
      attr(thing.shape, "x", round(-n.w / 2));
      attr(thing.shape, "y", round(-n.h / 2));
      attr(thing.shape, "width", round(n.w));
      attr(thing.shape, "height", round(n.h));
      attr(thing.shape, "href", n.src);
      attr(thing.shape, "opacity", n.drawn < 1 ? round(n.drawn) : null);
    },
  };
  // Simple outlines on a grid of 24 by 24.
  const ICONS = {
    check: "M4 12l5 5L20 6", cross: "M5 5l14 14M19 5L5 19", plus: "M12 4v16M4 12h16", minus: "M4 12h16", star: "M12 2l3 7h7l-5.5 4.5L18 21l-6-4-6 4 1.5-7.5L2 9h7z", heart: "M12 21s-8-5.5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 10c0 5.5-8 11-8 11z", bolt: "M13 2L4 14h7l-1 8 9-12h-7z", cloud: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 10a4 4 0 0 1 0 8z",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0", home: "M3 11l9-8 9 8M5 10v10h14V10", clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 3", laptop: "M5 5h14v10H5zM2 19h20", phone: "M8 2h8a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 19h2", server: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
    database: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3", lock: "M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3", mail: "M3 6h18v12H3zM3 7l9 7 9-7", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5", gear: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v4M12 18v4M2 12h4M18 12h4M5 5l3 3M16 16l3 3M19 5l-3 3M8 16l-3 3",
    book: "M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z", flag: "M5 21V4M5 4h13l-3 4 3 4H5", sun: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2", drop: "M12 3s6 7 6 11a6 6 0 0 1-12 0c0-4 6-11 6-11z", leaf: "M5 19C5 9 11 4 20 4c0 9-5 15-15 15zM5 19l8-8", box: "M12 3l8 4v10l-8 4-8-4V7zM4 7l8 4 8-4M12 11v10",
  };
  A.kinds.icon = {
    names: ["size", "icon"],
    start: () => ({ size: 48, thickness: 2 }),
    box: ({ now }) => [-now.size / 2, -now.size / 2, now.size / 2, now.size / 2],
    paint(thing) {
      const n = thing.now;
      const s = n.size / 24;
      if (!thing.shape) {
        thing.hold = thing.node.insertBefore(svg("g"), thing.node.firstChild);
        thing.shape = thing.hold.appendChild(svg("path"));
      }
      attr(thing.hold, "transform", `translate(${round(-n.size / 2)} ${round(-n.size / 2)}) scale(${round(s * 100) / 100})`);
      A.paintPath(thing.shape, ICONS[n.icon] ?? ICONS.box, { ...n, fill: n.fill ?? "none", color: n.color ?? "text" }, false);
    },
  };

  A.kinds.group = {
    names: [],
    points: true,
    start: () => ({}),
    made() {},
    box(thing) {
      const boxes = thing.children.filter((c) => c.now.shown || A.mode === "build").map((c) => c.box());
      if (!boxes.length) return [0, 0, 0, 0];
      return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
    },
    // A colour given to a group is its parts'.
    paint(thing) {
      const n = thing.now;
      if (n.drawn < 1) attr(thing.node, "opacity", round(n.opacity * n.fade * n.drawn));
    },
  };

  // --- What a program calls -----------------------------------------------------------------------------------------------------------
  const simple = (kind) => (options) => A.make(kind, {}, options);
  api.circle = simple("circle");
  api.dot = (options, ...more) => {
    const o = Array.isArray(options) || isThing(options) ? { at: options, ...more[0] } : typeof options === "number" ? { x: options, y: more[0], ...more[1] } : { ...options };
    return A.make("circle", { r: 7, fill: o.color ?? "accent", thickness: 0 }, { ...o, color: undefined });
  };
  api.ellipse = simple("ellipse");
  api.rect = simple("rect");
  api.square = (options = {}) => {
    const { size, side_length, sideLength = side_length, ...rest } = options;
    const side = size ?? sideLength ?? rest.w ?? rest.width ?? 80;
    return A.make("rect", { w: side, h: side }, { ...rest, w: undefined, width: undefined });
  };
  api.triangle = (options = {}) => {
    const { size = 80, ...rest } = options;
    const h = (size * Math.sqrt(3)) / 2;
    const [x, y] = [A.W / 2, A.H / 2];
    return A.make("polygon", { points: [[x, y - h / 2], [x + size / 2, y + h / 2], [x - size / 2, y + h / 2]] }, rest);
  };
  api.arc = (options = {}) => {
    const { from, to, start, end, ...rest } = options;
    return A.make("arc", { a: from ?? start ?? 0, b: to ?? end ?? 90 }, rest);
  };
  const joined = (extra) => (a, b, c) => {
    if (a !== undefined && b !== undefined && !A.isPlain(a)) return A.make("line", { ...extra, from: a, to: b }, c);
    return A.make("line", { ...extra }, a);
  };
  api.line = joined({});
  api.arrow = joined({ head: "end" });
  api.path = (a, b) => (Array.isArray(a) ? A.make("path", { points: a }, b) : typeof a === "string" ? A.make("path", { d: a }, b) : A.make("path", {}, a));
  api.polygon = (a, b) => (Array.isArray(a) && Array.isArray(a[0]) ? A.make("polygon", { points: a }, b) : A.make("polygon", {}, a));
  api.curve = (points, options) => A.make("path", { points, smooth: true }, options);
  api.icon = (name, options) => {
    if (!ICONS[name]) A.warn(`There is no icon “${name}”.${A.nearest(name, Object.keys(ICONS)) ? ` Did you mean “${A.nearest(name, Object.keys(ICONS))}”?` : ""} There are: ${Object.keys(ICONS).join(", ")}.`);
    return A.make("icon", { icon: name }, options);
  };
  api.picture = (name, options) => {
    const src = A.inputs[name];
    if (typeof src !== "string" || !src.startsWith("data:image/")) A.warn(`picture(“${name}”) needs an input of that name that is a picture.`);
    return A.make("picture", { src }, options);
  };
  api.group = (...parts) => {
    const options = A.isPlain(parts.at(-1)) ? parts.pop() : {};
    const { place, ...rest } = options;
    const thing = A.make("group", {}, {});
    for (const part of parts.flat(4)) if (isThing(part)) A.adopt(thing, part);
    A.settle(thing, A.apply(thing, place ? { ...rest, at: place } : rest));
    return thing;
  };
})();
