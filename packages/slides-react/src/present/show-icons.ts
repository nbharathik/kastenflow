// The drawings of the show's toolbar, from the editor's own set: the toolbar is plain DOM (runtime/toolbar.js), so each is made as an element.

import { ICONS, type IconName } from "../editor/ui/icons.ts";

const OF_TOOL: Partial<Record<string, IconName>> = {
  previous: "chevron-left",
  next: "chevron-right",
  overview: "grid-2x2",
  laser: "mouse-pointer-2",
  magnify: "zoom-in",
  notes: "notebook-pen",
  pen: "pen-line",
  highlighter: "highlighter",
  clear: "trash",
  black: "eye-off",
  white: "square",
  presenter: "users",
  screen: "monitor-play",
  fullscreen: "maximize",
  keys: "keyboard",
  end: "x",
};

const SVG = "http://www.w3.org/2000/svg";

export function showIcon(tool: string): SVGElement | null {
  const name = OF_TOOL[tool];
  if (!name) return null;
  const svg = document.createElementNS(SVG, "svg");
  for (const [key, value] of Object.entries({ viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", class: "ks-show-tool-icon" })) svg.setAttribute(key, value);
  for (const [tag, attributes] of ICONS[name]) {
    const part = document.createElementNS(SVG, tag);
    for (const [key, value] of Object.entries(attributes)) part.setAttribute(key, value);
    svg.append(part);
  }
  return svg;
}
