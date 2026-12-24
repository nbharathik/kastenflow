// The colours and letters a program draws with. A program names a colour (`accent`, `muted`), never a value, so the same animation is
// right on a light page, a dark page and in every deck. The still is drawn with the light set below and is recoloured in the app.

export interface AnimationTheme {
  text: string;
  muted: string;
  line: string;
  background: string;
  surface: string;
  accent: string;
  accent2: string;
  accent3: string;
  accent4: string;
  accent5: string;
  accent6: string;
  good: string;
  bad: string;
  warn: string;
  font: string;
  headingFont: string;
  mono: string;
  dark: boolean;
}

export const FONT = "Inter, Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, Menlo, Consolas, monospace";

export const LIGHT: AnimationTheme = {
  text: "#31302e",
  muted: "#64615c",
  line: "#d6d4d0",
  background: "#ffffff",
  surface: "#f4f3f1",
  accent: "#0075de",
  accent2: "#c2500a",
  accent3: "#1a7f52",
  accent4: "#7a4fd0",
  accent5: "#b83a74",
  accent6: "#8a6508",
  good: "#1a7f52",
  bad: "#c4403b",
  warn: "#a15c07",
  font: FONT,
  headingFont: "",
  mono: MONO,
  dark: false,
};
export const DARK: AnimationTheme = {
  ...LIGHT,
  text: "#e8e7e4",
  muted: "#a3a29f",
  line: "#464543",
  background: "#191919",
  surface: "#262626",
  accent: "#4b9bf5",
  accent2: "#f0925a",
  accent3: "#4cc38a",
  accent4: "#ab8df5",
  accent5: "#f07fb0",
  accent6: "#e0b34c",
  good: "#4cc38a",
  bad: "#ff7369",
  warn: "#f0b43c",
  dark: true,
};

/** Every font a theme names, as CSS writes them. */
export const familiesOf = (theme: AnimationTheme): string[] => [theme.font, theme.headingFont, theme.mono];

type RGB = [number, number, number];
const rgbOf = (hex: string): RGB => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as RGB;
const hexOf = (c: RGB): string => `#${c.map((n) => Math.round(n).toString(16).padStart(2, "0")).join("")}`;
const mix = (a: string, b: string, p: number): string => {
  const [x, y] = [rgbOf(a), rgbOf(b)];
  return hexOf([0, 1, 2].map((i) => x[i]! + (y[i]! - x[i]!) * p) as RGB);
};
const light = (hex: string): number => {
  const [r, g, b] = rgbOf(hex).map((n) => (n / 255 <= 0.04045 ? n / 255 / 12.92 : ((n / 255 + 0.055) / 1.055) ** 2.4)) as RGB;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** How well one colour reads on another: 1 to 21. */
export const contrast = (a: string, b: string): number => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
/** The colour moved towards the text until it can be read on the paper; a brand colour that already can stays as it is. */
export function readable(colour: string, paper: string, text: string, least = 3): string {
  for (let p = 0; p <= 1; p += 0.1) {
    const next = mix(colour, text, p);
    if (contrast(next, paper) >= least) return next;
  }
  return text;
}

/** A CSS colour as `#rrggbb`, or nothing. A see-through one is laid over `over`. */
function solid(value: string, over: string): string | null {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value.toLowerCase();
  const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:[\s,/]+([\d.]+)(%?))?\s*\)$/i.exec(value);
  if (!m) return null;
  const part = m[4] === undefined ? 1 : Number(m[4]) / (m[5] ? 100 : 1);
  return mix(over, hexOf([Number(m[1]), Number(m[2]), Number(m[3])]), part);
}

/**
 * The colours of the page an animation stands on, read from the element's own style: the words' colour, the paper behind it and the
 * accent colour a page names in `--color-accent` (or `--animation-accent`).
 */
export function themeFromPage(element: Element): AnimationTheme {
  const style = getComputedStyle(element);
  let paper: string | null = null;
  for (let at: Element | null = element; at && !paper; at = at.parentElement) {
    const back = getComputedStyle(at).backgroundColor;
    if (back && !/^(?:transparent|rgba\([^)]*,\s*0\))$/.test(back)) paper = solid(back, "#ffffff");
  }
  const background = paper ?? "#ffffff";
  const dark = light(background) < 0.2;
  const base = dark ? DARK : LIGHT;
  const text = solid(style.color, background) ?? base.text;
  const named = style.getPropertyValue("--animation-accent").trim() || style.getPropertyValue("--color-accent").trim();
  return { ...base, background, text: contrast(text, background) > 4.5 ? text : base.text, accent: readable(solid(named, background) ?? base.accent, background, text), font: style.fontFamily.replace(/["']?Inter Variable["']?/g, "Inter") || FONT };
}

/** The colours of a deck: its own accents, made to read on the slide where they are too pale for a line or a word. */
export function themeFromDeck(colors: Record<string, string>, fonts: { body?: string; heading?: string } = {}, paper?: string): AnimationTheme {
  const hex = (name: string, usual: string): string => (/^#[0-9a-f]{6}$/i.test(colors[name] ?? "") ? colors[name]!.toLowerCase() : usual);
  const background = paper && /^#[0-9a-f]{6}$/i.test(paper) ? paper.toLowerCase() : hex("bg1", "#ffffff");
  const dark = light(background) < 0.2;
  const base = dark ? DARK : LIGHT;
  const own = hex("text1", base.text);
  const text = contrast(own, background) >= 4.5 ? own : base.text;
  const accent = (n: number, usual: string) => readable(hex(`accent${n}`, usual), background, text);
  return {
    ...base,
    background,
    text,
    muted: readable(hex("text2", mix(text, background, 0.35)), background, text, 4.5),
    line: mix(background, text, 0.2),
    surface: mix(background, text, dark ? 0.08 : 0.05),
    accent: accent(1, base.accent),
    accent2: accent(2, base.accent2),
    accent3: accent(3, base.accent3),
    accent4: accent(4, base.accent4),
    accent5: accent(5, base.accent5),
    accent6: accent(6, base.accent6),
    font: fonts.body ? `${fonts.body}, ${FONT}` : FONT,
    headingFont: fonts.heading ? `${fonts.heading}, ${FONT}` : "",
  };
}

const COLOURS = ["text", "muted", "line", "background", "surface", "accent", "accent2", "accent3", "accent4", "accent5", "accent6", "good", "bad", "warn"] as const;
/** A still that was drawn with one set of colours in another, without running anything. */
export function recolour(still: string, to: AnimationTheme, from: AnimationTheme = LIGHT): string {
  const next = new Map<string, string>();
  for (const name of COLOURS) if (!next.has(from[name])) next.set(from[name], to[name]);
  return still.replace(/#[0-9a-f]{6}(?=")/g, (hex) => next.get(hex) ?? hex);
}
/** The still without its sheet of paper, for a place that has a paper of its own. */
export const withoutPaper = (still: string): string => still.replace(/^\s*<rect\b[^>]*\bid="paper"[^>]*\/>\s*/, "");
