// Words, numbers, formulas and lines of code. Words are measured as they will be drawn, so a box of words has its true size.
(() => {
  "use strict";
  const A = window.__anim;
  const { attr, clamp, round, svg } = A;
  const LINE = 1.32;

  const pen = document.createElement("canvas").getContext("2d");
  let widths = new Map();
  A.measure = (words, size, weight, font, italic) => {
    const key = `${weight}|${italic ? 1 : 0}|${font}|${words}`;
    let one = widths.get(key);
    if (one === undefined) {
      pen.font = `${italic ? "italic " : ""}${weight} 100px ${font}`;
      one = pen.measureText(words).width / 100;
      if (widths.size > 4000) widths = new Map();
      widths.set(key, one);
    }
    return one * size;
  };
  A.forgetWidths = () => widths.clear();
  const fontOf = (n) => (n.mono ? A.theme.mono : n.heading ? A.theme.headingFont || A.theme.font : A.theme.font);

  const linesOf = (thing) => {
    const n = thing.now;
    const words = n.text === undefined || n.text === null ? "" : typeof n.text === "number" ? A.sayNumber(n.text, n.format) : String(n.text);
    const key = `${words}|${n.size}|${n.weight}|${n.wrap}|${n.mono}`;
    if (thing.laid?.key === key) return thing.laid;
    const font = fontOf(n);
    const wide = (line) => A.measure(line, n.size, n.weight, font, n.italic);
    const lines = [];
    for (const line of words.split("\n")) {
      if (!n.wrap || wide(line) <= n.wrap) lines.push(line);
      else {
        let row = "";
        for (const word of line.split(" ")) {
          const next = row ? `${row} ${word}` : word;
          if (row && wide(next) > n.wrap) {
            lines.push(row);
            row = word;
          } else row = next;
        }
        lines.push(row);
      }
    }
    const each = lines.map(wide);
    thing.laid = { key, lines, each, w: Math.max(0, ...each), h: lines.length * n.size * (n.leading ?? LINE) };
    return thing.laid;
  };

  /** A number in words people read: thousands apart, no long tail. */
  A.sayNumber = (value, format) => {
    if (typeof format === "function") return String(format(value));
    if (!Number.isFinite(value)) return "";
    const places = typeof format === "number" ? format : Math.abs(value) >= 100 || Number.isInteger(value) ? 0 : 2;
    return value.toLocaleString("en-US", { minimumFractionDigits: typeof format === "number" ? places : 0, maximumFractionDigits: places }).replace("-", "−");
  };

  A.kinds.text = {
    names: ["text", "size", "weight", "align", "wrap", "mono", "italic", "heading", "format", "leading"],
    start: () => ({ text: "", size: 26, weight: 450, align: "center", color: "text" }),
    box(thing) {
      const { w, h } = linesOf(thing);
      const from = thing.now.align === "left" ? 0 : thing.now.align === "right" ? -w : -w / 2;
      return [from, -h / 2, from + w, h / 2];
    },
    paint(thing) {
      const n = thing.now;
      const { lines, each, w, h } = linesOf(thing);
      const node = (thing.shape ??= thing.node.insertBefore(svg("text"), thing.node.firstChild));
      const colour = thing.inkFrom ? (thing.inkFrom.now.fill !== undefined ? A.inkOn(thing.inkFrom.now.fill) : thing.now.color) : n.color;
      const flash = n.pulse > 0 ? A.mixColour(colour, "accent", n.pulse) : A.rgba(colour);
      A.setPaint(node, "fill", flash);
      attr(node, "font-family", fontOf(n));
      attr(node, "font-size", round(n.size));
      attr(node, "font-weight", n.weight);
      attr(node, "font-style", n.italic ? "italic" : null);
      const total = lines.reduce((sum, line) => sum + line.length, 0);
      const part = Math.min(n.typed, n.drawn);
      let left = part >= 1 ? Infinity : part * (total + 1);
      const key = `${thing.laid.key}|${n.align}|${left === Infinity ? "" : round(left)}`;
      if (thing.drawnKey === key) return;
      thing.drawnKey = key;
      const step = h / lines.length;
      // Lines start at the left of their own room, so words that are being typed do not slide about.
      const spans = [];
      lines.forEach((line, i) => {
        const x = round(n.align === "left" ? 0 : n.align === "right" ? -each[i] : -each[i] / 2);
        const y = round(-h / 2 + step * (i + 0.5) + n.size * 0.355);
        const whole = Math.floor(left);
        const say = (words, solid, start) => {
          if (!words && !start) return;
          const span = svg("tspan");
          if (start) {
            span.setAttribute("x", x);
            span.setAttribute("y", y);
          }
          if (solid < 1) span.setAttribute("fill-opacity", round(solid));
          if (start && solid === 1 && words === line) span.dataset.w = round(each[i]);
          span.textContent = words;
          spans.push(span);
        };
        if (left >= line.length) say(line, 1, true);
        else {
          say(line.slice(0, Math.max(0, whole)), 1, true);
          say(line.slice(Math.max(0, whole), Math.max(0, whole) + 1), clamp(left - whole), false);
          say(line.slice(Math.max(0, whole) + 1), 0, false);
        }
        left -= line.length;
      });
      node.replaceChildren(...spans);
      thing.size = { w, h };
    },
  };

  const signAt = (at = [0, 0], scale = 1) => `translate(${round(at[0])} ${round(at[1])})${scale === 1 ? "" : ` scale(${round(scale * 1000) / 1000})`}`;

  // --- Formulas: outlines the app makes from TeX, asked for once and kept ----------------------------------------------------------
  A.tex = new Map();
  A.texWanted = new Set();
  A.kinds.formula = {
    names: ["tex", "size"],
    made: ({ now }) => void (A.tex.has(now.tex) || A.texWanted.add(now.tex)),
    start: () => ({ tex: "", size: 34, color: "text" }),
    box({ now }) {
      const f = A.tex.get(now.tex);
      if (!f) {
        if (!A.tex.has(now.tex)) A.texWanted.add(now.tex);
        const guess = Math.max(1, now.tex.replace(/\\[a-z]+|[{}^_]/gi, "x").length * 0.45);
        return [(-guess * now.size) / 2, -now.size / 2, (guess * now.size) / 2, now.size / 2];
      }
      return [(-f.w * now.size) / 2, (-f.h * now.size) / 2, (f.w * now.size) / 2, (f.h * now.size) / 2];
    },
    paint(thing) {
      const n = thing.now;
      const f = A.tex.get(n.tex);
      if (!f) return void (A.tex.has(n.tex) || A.texWanted.add(n.tex));
      if (thing.drawnKey !== n.tex) {
        thing.drawnKey = n.tex;
        thing.hold?.remove();
        thing.hold = thing.node.insertBefore(svg("g"), thing.node.firstChild);
        thing.moved = false;
        thing.parts = f.parts.map(({ d, at, scale, window: w }) => {
          const move = signAt(at, scale);
          if (!w) return thing.hold.appendChild(svg("path", { d, transform: move }));
          // A stretched sign, such as the line of a root, is cut off where its place ends.
          return thing.hold.appendChild(svg("svg", { x: at[0], y: at[1], width: round(w.w), height: round(w.h), viewBox: w.view, preserveAspectRatio: w.ratio })).appendChild(svg("path", { d }));
        });
      }
      attr(thing.hold, "transform", `translate(${round((-f.w * n.size) / 2)} ${round((-f.h * n.size) / 2)}) scale(${round(n.size * 10) / 1e4})`);
      const count = thing.parts.length;
      // On its way from another formula or to one: the signs both have go over, the others leave first and come last (`moves.js`).
      const [came, went] = [n.came ?? 1, n.went ?? 0];
      const away = came < 1 || went > 0;
      if (away || thing.moved) {
        thing.moved = away;
        thing.parts.forEach((node, i) => {
          const { at = [0, 0], scale = 1, window: cut } = f.parts[i];
          const from = came < 1 ? thing.cameFrom[i] : null;
          if (!cut) attr(node, "transform", from ? signAt(A.lerp(from.at, at, came), A.lerp(from.scale, scale, came)) : signAt(at, scale));
          // Until the move begins the old formula still shows the shared signs itself.
          attr(node, "opacity", !away || (from && came > 0) ? null : round(from ? 0 : came < 1 ? clamp(came * 2 - 1) : thing.wentTo.has(i) ? 0 : clamp(1 - went * 2)));
        });
      }
      const colour = n.pulse > 0 ? A.mixColour(n.color, "accent", n.pulse) : A.rgba(n.color);
      const drawn = Math.min(n.drawn, n.typed);
      thing.parts.forEach((node, i) => {
        // Written sign by sign: each is outlined first and then filled, a few at a time.
        const p = drawn >= 1 ? 1 : clamp((drawn * (count + 4) - i) / 5);
        const { color: own, window: cut } = f.parts[i];
        A.setPaint(node, "fill", own ? A.rgba(own) : colour, clamp(p * 2 - 1));
        const outline = p > 0 && p < 1 && !cut;
        attr(node, "stroke", outline ? A.css(own ?? colour) : null);
        attr(node, "stroke-width", outline ? 14 : null);
        attr(node, "pathLength", outline ? 1 : null);
        attr(node, "stroke-dasharray", outline ? `${round(clamp(p * 2))} 2` : null);
        attr(node, "display", p > 0 ? null : "none");
      });
    },
  };

  const api = A.api;
  api.text = (words, options) => (A.isPlain(words) && options === undefined ? A.make("text", {}, words) : typeof words === "function" ? A.make("text", {}, { ...options, text: words }) : A.make("text", { text: words }, options));
  api.formula = (tex, options) => (A.isPlain(tex) ? A.make("formula", {}, tex) : A.make("formula", { tex: String(tex) }, options));
  /** The heading of the picture, at the top. */
  api.title = (words, options) => (A.heading = A.make("text", { text: words, size: 34, weight: 650, heading: true, y: 44 }, options));
  /** A line of words at the foot. */
  api.caption = (words, options) => (A.footing = A.make("text", { text: words, size: 22, color: "muted", y: A.H - 34 }, options));
  /** What the picture shows, for people who cannot see it. It is no part of the picture: the app keeps it in the file. */
  api.description = (words) => {
    A.about = String(words ?? "").trim().slice(0, 2000);
  };

  // --- Lines of code -------------------------------------------------------------------------------------------------------------------
  const KEYWORDS = /^(?:const|let|var|function|return|if|else|for|while|do|of|in|new|class|import|from|export|await|async|def|elif|print|pass|lambda|and|or|not|None|True|False|true|false|null|try|except|catch|finally|with|as|yield|break|continue|fn|pub|mut|match|struct|enum|impl|use|SELECT|FROM|WHERE|GROUP|ORDER|BY|JOIN|ON|AND|OR|LIMIT|AS)$/;
  const TOKENS = /(\/\/.*|#.*|--.*)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)|(\s+|.)/g;
  const colourOf = (m) => (m[1] ? "muted" : m[2] ? "good" : m[3] ? "accent2" : m[4] && KEYWORDS.test(m[4]) ? "accent" : "text");
  A.kinds.codeLine = {
    names: ["text", "size"],
    start: () => ({ text: "", size: 20, weight: 450 }),
    box: ({ now }) => [0, (-now.size * 1.5) / 2, A.measure(now.text, now.size, 450, A.theme.mono), (now.size * 1.5) / 2],
    paint(thing) {
      const n = thing.now;
      const node = (thing.shape ??= thing.node.appendChild(svg("text")));
      attr(node, "font-family", A.theme.mono);
      attr(node, "font-size", round(n.size));
      attr(node, "y", round(n.size * 0.34));
      const shown = n.typed >= 1 && n.drawn >= 1 ? Infinity : Math.floor(Math.min(n.typed, n.drawn) * (n.text.length + 1));
      const key = `${n.text}|${shown}`;
      if (thing.drawnKey === key) return;
      thing.drawnKey = key;
      let at = 0;
      node.replaceChildren(
        ...[...n.text.slice(0, shown).matchAll(TOKENS)].map((m) => {
          const span = svg("tspan", { x: round(A.measure(n.text.slice(0, at), n.size, 450, A.theme.mono)), fill: A.css(colourOf(m)) });
          span.textContent = m[0];
          at += m[0].length;
          return span;
        }),
      );
    },
  };
  /** Lines of code, each a thing of its own: `code.lines`, and `code.focus(2, 3)` to look at some of them. */
  api.code = (source, options = {}) => {
    const { size = 20, numbers = false, x, y, ...rest } = options;
    const lines = String(source).replace(/^\n|\s+$/g, "").split("\n");
    const indent = Math.min(...lines.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)[0].length));
    const things = lines.map((line, i) => A.make("codeLine", { text: line.slice(indent), size, x: 0, y: i * size * 1.5 }, {}));
    if (numbers) things.forEach((_, i) => things.push(A.make("text", { text: String(i + 1), size: size * 0.8, color: "muted", mono: true, align: "right", x: -14, y: i * size * 1.5 }, {})));
    const block = api.group(...things);
    block.lines = things.slice(0, lines.length);
    A.settle(block, A.apply(block, { at: [x ?? A.W / 2, y ?? A.H / 2], ...rest }));
    block.focus = (...which) => {
      const on = new Set(which.flat());
      return A.together(...block.lines.map((line, i) => line.to({ opacity: on.size === 0 || on.has(i + 1) ? 1 : 0.28 }, 0.4)));
    };
    return block;
  };
})();
