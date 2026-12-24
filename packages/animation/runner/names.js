// The names a program can use, and the names people know from other tools for the same things.
(() => {
  "use strict";
  const A = window.__anim;
  const { api } = A;
  const SAME = {
    rectangle: "rect", roundedRect: "rect", RoundedRectangle: "rect", label: "text", Tex: "formula", MathTex: "formula", tex: "formula", math: "formula", image: "picture", ImageMobject: "picture", VGroup: "group", Polyline: "path", polyline: "path", sector: "arc", Point: "dot",
    ValueTracker: "value", signal: "value", createSignal: "value", always_redraw: "redraw", alwaysRedraw: "redraw", add_updater: "always", LaggedStart: "stagger", LaggedStartMap: "stagger", AnimationGroup: "together", all: "together", parallel: "together", Succession: "chain", sequence: "chain", series: "chain",
    next_slide: "step", nextSlide: "step", beginSlide: "step", pause: "wait", waitFor: "wait", ReplacementTransform: "transform", morph: "transform", GrowFromCenter: "grow", GrowFromEdge: "growFrom", growIn: "grow", ShowCreation: "create", drawIn: "create", Flash: "indicate", highlight: "indicate", pulse: "indicate",
    MoveAlongPath: "moveAlong", typewriter: "typeOut", typeIn: "typeOut", AddTextLetterByLetter: "typeOut", CyclicReplace: "swap", NumberLine: "numberLine", BarChart: "bars", barChart: "bars", matrix: "cells", Matrix: "cells", Code: "code", codeBlock: "code", nextTo: "rightOf", toRightOf: "rightOf", toLeftOf: "leftOf", onDrag: "drag", draggable: "drag", checkbox: "toggle", select: "choice", mix: null,
  };
  const put = (name, value) => Object.defineProperty(window, name, { value, writable: true, configurable: true });

  api.mix = (a, b, p = 0.5) => A.css(A.mixColour(a, b, p));
  api.soft = (colour, part = 16) => `${colour}/${part}`;
  api.color = (name) => A.css(name);
  api.clamp = A.clamp;
  api.lerp = A.lerp;
  api.sine = Math.sin;
  /** A table as a list of rows: by the input's name, or from the text of one. */
  api.rows = (name) => {
    const text = A.inputs[name] ?? (typeof name === "string" && name.includes("\n") ? name : undefined);
    if (Array.isArray(text)) return text;
    if (text === undefined) return A.warn(`There is no input called “${name}”.${Object.keys(A.inputs).length ? ` There are: ${Object.keys(A.inputs).join(", ")}.` : ""}`), [];
    return A.rowsOf(text);
  };
  api.input = (name, usual) => A.inputs[name] ?? usual;
  delete api.sine;

  /** Puts the library's names where a program finds them. */
  A.offer = () => {
    for (const name of Object.keys(api)) {
      const value = api[name];
      put(name, value);
      if (typeof value === "function" && name !== "color") put(name[0].toUpperCase() + name.slice(1), function (...args) {
        return value(...args);
      });
    }
    for (const name in SAME) if (SAME[name]) put(name, function (...args) {
      return api[SAME[name]](...args);
    });
    put("inputs", A.inputs);
    put("W", A.W);
    put("H", A.H);
    // The size of the page as ordinary web code reads it.
    put("innerWidth", A.W);
    put("innerHeight", A.H);
  };
  /** Every name of the library, to say which was meant when one is not known. */
  A.names = () => [...Object.keys(api), ...Object.keys(SAME)];
})();
