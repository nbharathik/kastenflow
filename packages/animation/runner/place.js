// Places without arithmetic: beside a thing, in a row, in a grid, at an edge of the picture.
(() => {
  "use strict";
  const A = window.__anim;
  const api = A.api;
  const MARGIN = 40;

  /** Where the room begins at the top or the foot of the picture: under a title, over a line of words and the controls. */
  const clear = (thing, x, w, top) => {
    let edge = top ? MARGIN : A.H - MARGIN;
    for (const other of top ? [A.heading] : [A.footing, ...A.tray]) {
      if (!other || other === thing) continue;
      const b = other.stageBox();
      if (b[0] >= x + w / 2 || b[2] <= x - w / 2) continue;
      edge = top ? Math.max(edge, b[3] + 14) : Math.min(edge, b[1] - 14);
    }
    return edge;
  };

  /** Where the middle of `thing` comes to stand for a place: a point, a thing, `{ side, of, gap }`, or words such as `top left`. */
  A.placeOf = (where, thing) => {
    const b = thing.stageBox ? thing.stageBox() : thing.box();
    const [w, h] = [b[2] - b[0], b[3] - b[1]];
    while (A.isPlain(where) && where.at !== undefined) where = where.at;
    if (typeof where === "function") where = where();
    if (typeof where === "string") {
      const x = /left/.test(where) ? MARGIN + w / 2 : /right/.test(where) ? A.W - MARGIN - w / 2 : A.W / 2;
      return [x, /top/.test(where) ? clear(thing, x, w, true) + h / 2 : /bottom/.test(where) ? clear(thing, x, w, false) - h / 2 : A.H / 2];
    }
    if (A.isPlain(where) && where.side) {
      const of = where.of instanceof A.Thing ? where.of.stageBox() : [...A.pair(where.of), ...A.pair(where.of)];
      const mid = [(of[0] + of[2]) / 2, (of[1] + of[3]) / 2];
      const gap = where.gap;
      if (where.side === "above") return [mid[0], of[1] - gap - h / 2];
      if (where.side === "below") return [mid[0], of[3] + gap + h / 2];
      if (where.side === "left") return [of[0] - gap - w / 2, mid[1]];
      return [of[2] + gap + w / 2, mid[1]];
    }
    const p = A.pair(where);
    if (!p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) {
      A.warn("This place is not known. Give a point such as [480, 270], a thing, above(thing), or words such as “top left”.");
      return [A.W / 2, A.H / 2];
    }
    return p;
  };

  // Used as the options themselves, or spread into them: text("mass", above(ball)) or text("mass", { ...above(ball), size: 20 }).
  const beside = (side, usual) => (of, gap = usual) => {
    if (of === undefined || (!(of instanceof A.Thing) && !Array.isArray(of))) A.warn(`${side === "left" || side === "right" ? `${side}Of` : side}() needs the thing to stand beside.`);
    return { at: { side, of: of ?? [A.W / 2, A.H / 2], gap } };
  };
  api.above = beside("above", 10);
  api.below = beside("below", 10);
  api.leftOf = beside("left", 14);
  api.rightOf = beside("right", 14);
  Object.defineProperty(api, "center", { value: [480, 270], writable: true, enumerable: true });

  const flat = (things) => things.flat(4).filter((t) => t instanceof A.Thing);
  const width = (t) => t.box()[2] - t.box()[0];
  const height = (t) => t.box()[3] - t.box()[1];

  const line = (down) => (...args) => {
    const options = A.isPlain(args.at(-1)) ? args.pop() : {};
    const { gap = 24, align = "center", at, x, y, ...rest } = options;
    const things = flat(args);
    const [cx, cy] = at !== undefined ? A.placeOf(at, { box: () => [0, 0, 0, 0] }) : [x ?? A.W / 2, y ?? A.H / 2];
    const size = down ? height : width;
    const across = down ? width : height;
    const total = things.reduce((sum, t) => sum + size(t), 0) + gap * Math.max(0, things.length - 1);
    const widest = Math.max(0, ...things.map(across));
    let from = (down ? cy : cx) - total / 2;
    for (const thing of things) {
      const s = size(thing);
      const spare = (widest - across(thing)) / 2;
      const side = (down ? cx : cy) + (align === "left" || align === "top" || align === "start" ? -spare : align === "right" || align === "bottom" || align === "end" ? spare : 0);
      if (down) thing.moveTo(side, from + s / 2);
      else thing.moveTo(from + s / 2, side);
      from += s + gap;
    }
    const group = api.group(...things, rest);
    if (at !== undefined) group.place(at);
    return group;
  };
  api.row = line(false);
  api.column = line(true);

  /** Things in rows of `columns`, each in a room as large as the largest. */
  api.grid = (...args) => {
    const options = A.isPlain(args.at(-1)) ? args.pop() : {};
    const things = flat(args);
    const { columns = Math.ceil(Math.sqrt(things.length)), gap = 20, at, x, y, ...rest } = options;
    const [gx, gy] = Array.isArray(gap) ? gap : [gap, gap];
    const w = Math.max(0, ...things.map(width)) + gx;
    const h = Math.max(0, ...things.map(height)) + gy;
    const rows = Math.ceil(things.length / columns);
    const [cx, cy] = at === undefined ? [x ?? A.W / 2, y ?? A.H / 2] : [A.W / 2, A.H / 2];
    things.forEach((thing, i) => thing.moveTo(cx + ((i % columns) - (columns - 1) / 2) * w, cy + (Math.floor(i / columns) - (rows - 1) / 2) * h));
    const group = api.group(...things, rest);
    if (at !== undefined) group.place(at);
    return group;
  };
})();
