// The colours a board's picture is drawn in. A picture leaves the app, so it
// names its colours itself instead of reading the window's theme: light
// unless asked otherwise, and the same on every computer.

export interface Look {
  paper: string;
  card: string;
  ink: string;
  muted: string;
  line: string;
  /** The JSON Canvas presets "1" to "6", as the board shows them in this theme. */
  presets: readonly string[];
}

export const LIGHT: Look = {
  paper: "#ffffff",
  card: "#ffffff",
  ink: "#31302e",
  muted: "#64615c",
  line: "#e6e6e5",
  presets: ["#e5484d", "#ef6c1a", "#d69e00", "#2b9a66", "#0b98b8", "#8e4ec6"],
};

export const DARK: Look = {
  paper: "#151515",
  card: "#1f1f1f",
  ink: "#e8e7e4",
  muted: "#a3a29f",
  line: "#3a3a3a",
  presets: ["#ff6b6f", "#ff8b3e", "#f5c542", "#4cc38a", "#3ec5e6", "#b98cf2"],
};

/** `share` (0 to 1) of `over` on `under`, both "#rrggbb": what color-mix shows, for programs that do not know it. */
export function mix(over: string, under: string, share: number): string {
  const part = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => Math.round(part(over, at) * share + part(under, at) * (1 - share)).toString(16).padStart(2, "0")).join("")}`;
}

/** A board colour in this look; undefined for none. */
export function paint(look: Look, color: string | undefined): string | undefined {
  if (!color) return undefined;
  if (/^[1-6]$/.test(color)) return look.presets[Number(color) - 1];
  return /^#[0-9a-f]{6}$/i.test(color) ? color : undefined;
}
