// The colours of an exported page, as plain values: the file has to look like the app where the app is not. They are the app's own
// (`styles.css`, and `pages/editor/styles/tokens.css` for the colours a page can choose), in its light and its dark.

import type { Color } from "@kastenflow/web-viewer/render";

export type Theme = "light" | "dark";

interface Palette {
  canvas: string;
  panel: string;
  line: string;
  strong: string;
  ink: string;
  muted: string;
  faint: string;
  accent: string;
  code: string;
  codeWell: string;
  /** Text in a colour, a highlight behind text, and a callout's ground. */
  text: Record<Color, string>;
  highlight: Record<Color, string>;
  tone: Record<Color, string>;
}

export const PALETTES: Record<Theme, Palette> = {
  light: {
    canvas: "#ffffff",
    panel: "#f7f6f4",
    line: "rgb(0 0 0 / 0.085)",
    strong: "rgb(0 0 0 / 0.16)",
    ink: "#31302e",
    muted: "#64615c",
    faint: "#6f6c67",
    accent: "#0075de",
    code: "#c4403b",
    codeWell: "rgb(100 97 92 / 0.15)",
    text: { gray: "#787774", brown: "#9f6b53", orange: "#d9730d", yellow: "#cb912f", green: "#448361", blue: "#337ea9", purple: "#9065b0", pink: "#c14c8a", red: "#d44c47" },
    highlight: { gray: "#e3e1dd", brown: "#eedbd3", orange: "#f9dbbf", yellow: "#f8e6a5", green: "#cbebd0", blue: "#c7e6fd", purple: "#e8dafa", pink: "#fad6e5", red: "#fed6d2" },
    tone: { gray: "#f1f1ef", brown: "#f4eeee", orange: "#fbecdd", yellow: "#fbf3db", green: "#edf3ec", blue: "#e7f3f8", purple: "#f6f3f9", pink: "#faf1f5", red: "#fdebec" },
  },
  dark: {
    canvas: "#191919",
    panel: "#202020",
    line: "rgb(255 255 255 / 0.08)",
    strong: "rgb(255 255 255 / 0.15)",
    ink: "#e8e7e4",
    muted: "#a3a29f",
    faint: "#8f8e8b",
    accent: "#4b9bf5",
    code: "#ff7369",
    codeWell: "rgb(163 162 159 / 0.15)",
    text: { gray: "#9b9b9b", brown: "#ba856f", orange: "#c77d48", yellow: "#ca9849", green: "#529e72", blue: "#5e87c9", purple: "#9d68d3", pink: "#d15796", red: "#df5452" },
    highlight: { gray: "#40403d", brown: "#4d3b34", orange: "#573c21", yellow: "#4f451a", green: "#2c4732", blue: "#264358", purple: "#463955", pink: "#543543", red: "#573532" },
    tone: { gray: "#2f2f2f", brown: "#4a3228", orange: "#5c3b23", yellow: "#564328", green: "#243d30", blue: "#143a4e", purple: "#3c2d49", pink: "#4e2c3c", red: "#522e2a" },
  },
};

export const COLOR_NAMES = Object.keys(PALETTES.light.text) as Color[];

const NAMES = ["canvas", "panel", "line", "strong", "ink", "muted", "faint", "accent", "code", "codeWell"] as const;

/** The colours as declarations, for the rule that holds the whole page. */
export function declared(theme: Theme): string {
  const palette = PALETTES[theme];
  const own = NAMES.map((name) => `--${name.toLowerCase()}:${palette[name]}`);
  const sets = (["text", "highlight", "tone"] as const).flatMap((set) => Object.entries(palette[set]).map(([color, value]) => `--${set}-${color}:${value}`));
  return [`color-scheme:${theme}`, ...own, ...sets].join(";");
}
