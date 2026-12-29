// What the rest of the library stands on: words of warning, names that are nearly right, colours by the theme's names, easing
// and the small geometry of paths.
(() => {
  "use strict";
  const A = window.__anim;
  const SVG = "http://www.w3.org/2000/svg";

  A.svg = (name, attributes) => {
    const node = document.createElementNS(SVG, name);
    if (attributes) for (const key in attributes) node.setAttribute(key, attributes[key]);
    return node;
  };
  /** Sets an attribute when it is not already so: writing less keeps a frame light. */
  A.attr = (node, name, value) => {
    const kept = node.__a ?? (node.__a = {});
    if (kept[name] === value) return;
    kept[name] = value;
    if (value === null || value === undefined) node.removeAttribute(name);
    else node.setAttribute(name, value);
  };
  A.round = (n) => Math.round(n * 100) / 100;
  A.clamp = (n, from = 0, to = 1) => Math.min(to, Math.max(from, n));
  A.isPlain = (value) => value !== null && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype;

  // --- Where in the program ----------------------------------------------------------------------------------------------
  A.OFFSET = 2;
  Error.stackTraceLimit = 30;
  A.lineIn = (stack) => {
    const match = /animation\.js:(\d+)/.exec(String(stack || ""));
    return match ? Number(match[1]) - A.OFFSET : null;
  };
  A.lineNow = () => A.lineIn(new Error().stack);

  A.warnings = [];
  /** Something to tell the writer, once for each line and wording. */
  A.warn = (message, line = A.lineNow()) => {
    if (A.warnings.length < 40 && !A.warnings.some((w) => w.message === message && w.line === line)) A.warnings.push({ message, line });
  };

  const distance = (a, b) => {
    const row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      let last = row[0];
      row[0] = i;
      for (let j = 1; j <= b.length; j++) {
        const above = row[j];
        row[j] = Math.min(above + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
        last = above;
      }
    }
    return row[b.length];
  };
  /** The name in `names` closest to `name`, when one is close enough to be what was meant. */
  A.nearest = (name, names) => {
    const low = String(name).toLowerCase();
    let best = null;
    let least = Math.max(2, Math.floor(low.length / 2.5)) + 1;
    for (const other of names) {
      const d = distance(low, other.toLowerCase());
      if (d < least) [best, least] = [other, d];
    }
    return best;
  };

  // --- Colours -------------------------------------------------------------------------------------------------------------
  A.LIGHT = { text: "#31302e", muted: "#64615c", line: "#d6d4d0", background: "#ffffff", surface: "#f4f3f1", accent: "#0075de", accent2: "#c2500a", accent3: "#1a7f52", accent4: "#7a4fd0", accent5: "#b83a74", accent6: "#8a6508", good: "#1a7f52", bad: "#c4403b", warn: "#a15c07", font: "Inter, Helvetica, Arial, sans-serif", headingFont: "", mono: "ui-monospace, Menlo, Consolas, monospace", dark: false };
  A.theme = A.LIGHT;
  const THEIR_WORDS = { ink: "text", foreground: "text", white: "background", black: "text", primary: "accent", accent1: "accent", secondary: "accent2", grey: "muted", gray: "muted", subtle: "muted", border: "line", success: "good", danger: "bad", error: "bad", warning: "warn", bg: "background", paper: "background", panel: "surface" };
  const COLOUR_NAMES = ["text", "muted", "line", "background", "surface", "accent", "accent2", "accent3", "accent4", "accent5", "accent6", "good", "bad", "warn"];
  const parsed = new Map();
  let ink = null;

  const parse = (value) => {
    let hex = /^#([0-9a-f]{3,8})$/i.exec(value)?.[1];
    if (hex) {
      if (hex.length < 5) hex = [...hex].map((c) => c + c).join("");
      const n = (i) => Number.parseInt(hex.slice(i, i + 2), 16);
      return [n(0), n(2), n(4), hex.length > 6 ? n(6) / 255 : 1];
    }
    const numbers = /^rgba?\(([^)]+)\)$/i.exec(value)?.[1].split(/[\s,/]+/).filter(Boolean).map((n) => (n.endsWith("%") ? Number.parseFloat(n) / 100 : Number(n)));
    if (numbers && numbers.length >= 3 && numbers.every(Number.isFinite)) return [numbers[0], numbers[1], numbers[2], numbers[3] ?? 1];
    ink ??= document.createElement("canvas").getContext("2d");
    ink.fillStyle = "#010203";
    ink.fillStyle = value;
    const read = ink.fillStyle;
    return read === "#010203" ? null : parse(read);
  };

  /** A colour as red, green, blue and how solid: a name of the theme, `name/40` for 40% of it, or any CSS colour. Null is no paint. */
  A.rgba = (value) => {
    if (value === undefined || value === null || value === "none" || value === "transparent" || value === false) return null;
    if (Array.isArray(value)) return value;
    const key = String(value);
    if (parsed.has(key)) return parsed.get(key);
    const [name, part] = key.split("/");
    const word = THEIR_WORDS[name.trim()] ?? name.trim();
    let out = A.theme[word] ? parse(A.theme[word]) : part === undefined || !/^\s*[\d.]+%?\s*$/.test(part) ? parse(key) : parse(word);
    if (!out) {
      const near = A.nearest(name, COLOUR_NAMES);
      A.warn(`There is no colour “${key}”.${near ? ` Did you mean “${near}”?` : ""} The names are ${COLOUR_NAMES.join(", ")}, or use a CSS colour.`);
      out = parse(A.theme.text ?? "#222222");
    } else if (part !== undefined && !key.includes("(")) out = [out[0], out[1], out[2], out[3] * A.clamp(Number.parseFloat(part) / 100)];
    parsed.set(key, out);
    return out;
  };
  A.newTheme = (theme) => {
    A.theme = { ...A.LIGHT, ...theme };
    parsed.clear();
  };
  A.hex = ([r, g, b]) => "#" + [r, g, b].map((n) => Math.round(A.clamp(n, 0, 255)).toString(16).padStart(2, "0")).join("");
  A.css = (value) => {
    const c = A.rgba(value);
    return !c ? "none" : c[3] >= 0.999 ? A.hex(c) : `rgba(${Math.round(c[0])}, ${Math.round(c[1])}, ${Math.round(c[2])}, ${A.round(c[3])})`;
  };
  A.mixColour = (a, b, p) => {
    const from = A.rgba(a) ?? [...(A.rgba(b) ?? [0, 0, 0, 0]).slice(0, 3), 0];
    const to = A.rgba(b) ?? [...from.slice(0, 3), 0];
    return from.map((n, i) => n + (to[i] - n) * p);
  };
  const light = (c) => {
    const [r, g, b] = c.map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  A.contrast = (a, b) => {
    const [x, y] = [light(a), light(b)];
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  /** `top` as it looks laid over the solid colour `under`. */
  A.over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3])).concat(1);
  /** The colour of words on `fill`: the theme's text or its background, whichever reads better. */
  A.inkOn = (fill) => {
    const paper = A.rgba("background") ?? [255, 255, 255, 1];
    const c = A.rgba(fill);
    const ground = c ? A.over(c, paper) : paper;
    const [text, back] = [A.rgba("text"), paper];
    return A.contrast(text, ground) >= Math.min(4.5, A.contrast(back, ground)) ? "text" : "background";
  };

  // --- Easing ----------------------------------------------------------------------------------------------------------------
  const smooth = (p) => (p < 0.5 ? 4 * p * p * p : 1 - (-2 * p + 2) ** 3 / 2);
  const EASES = {
    smooth,
    linear: (p) => p,
    in: (p) => p * p * p,
    out: (p) => 1 - (1 - p) ** 3,
    overshoot: (p) => 1 + 2.2 * (p - 1) ** 3 + 1.2 * (p - 1) ** 2,
    bounce: (p) => {
      const n = 7.5625;
      if (p < 1 / 2.75) return n * p * p;
      if (p < 2 / 2.75) return n * (p -= 1.5 / 2.75) * p + 0.75;
      if (p < 2.5 / 2.75) return n * (p -= 2.25 / 2.75) * p + 0.9375;
      return n * (p -= 2.625 / 2.75) * p + 0.984375;
    },
    thereAndBack: (p) => smooth(p < 0.5 ? p * 2 : 2 - p * 2),
  };
  const EASE_WORDS = { ease: "smooth", inout: "smooth", easeinout: "smooth", easeinoutcubic: "smooth", easein: "in", easeout: "out", easeincubic: "in", easeoutcubic: "out", spring: "overshoot", back: "overshoot", easeoutback: "overshoot", easeoutbounce: "bounce", thereandback: "thereAndBack", there_and_back: "thereAndBack" };
  A.easeOf = (ease) => {
    if (typeof ease === "function") return ease;
    if (ease === undefined || ease === null) return smooth;
    const found = EASES[ease] ?? EASES[EASE_WORDS[String(ease).toLowerCase()]];
    if (found) return found;
    const near = A.nearest(ease, Object.keys(EASES));
    A.warn(`There is no ease “${ease}”.${near ? ` Did you mean “${near}”?` : ""} The names are ${Object.keys(EASES).join(", ")}.`);
    return smooth;
  };

  // --- Paths --------------------------------------------------------------------------------------------------------------------
  const ruler = A.svg("path");
  /** `count` points along a path, evenly spaced. */
  A.sample = (d, count = 96) => {
    ruler.setAttribute("d", d);
    const length = ruler.getTotalLength();
    const closed = /z\s*$/i.test(d);
    return Array.from({ length: count }, (_, i) => {
      const p = ruler.getPointAtLength((length * i) / (closed ? count : count - 1));
      return [p.x, p.y];
    });
  };
  A.pathLength = (d) => {
    ruler.setAttribute("d", d);
    return ruler.getTotalLength();
  };
  /** Lines from point to point. Between two points that are marked as out of sight (a third number) nothing is drawn. */
  A.polyline = (points, closed) => points.map(([x, y, out], i) => `${i && !(!closed && out > 0.5 && points[i - 1][2] > 0.5) ? "L" : "M"}${A.round(x)} ${A.round(y)}`).join("") + (closed ? "Z" : "");
  /** A smooth line through the points. */
  A.curve = (points, closed) => {
    const n = points.length;
    if (n < 3) return A.polyline(points, closed);
    const at = (i) => (closed ? points[(i + n) % n] : points[A.clamp(i, 0, n - 1)]);
    let d = `M${A.round(points[0][0])} ${A.round(points[0][1])}`;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const c = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6, p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6, p2[0], p2[1]];
      d += `C${c.map(A.round).join(" ")}`;
    }
    return d + (closed ? "Z" : "");
  };
  /** The second list of points turned (and reversed) so that a shape changes into the other by the shortest way. */
  A.lineUp = (from, to) => {
    const n = from.length;
    const cost = (list, shift) => {
      let sum = 0;
      for (let i = 0; i < n; i += 4) {
        const b = list[(i + shift) % n];
        sum += (from[i][0] - b[0]) ** 2 + (from[i][1] - b[1]) ** 2;
      }
      return sum;
    };
    let best = { cost: Infinity, list: to, shift: 0 };
    for (const list of [to, [...to].reverse()]) {
      for (let shift = 0; shift < n; shift += 2) {
        const c = cost(list, shift);
        if (c < best.cost) best = { cost: c, list, shift };
      }
    }
    return from.map((_, i) => best.list[(i + best.shift) % n]);
  };
})();
