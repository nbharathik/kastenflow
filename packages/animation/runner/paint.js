// Paint: the colours of a shape, and how much of its line is drawn.
(() => {
  "use strict";
  const A = window.__anim;
  const { attr, clamp, round } = A;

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
