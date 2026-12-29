// How far apart two colours look, and how well one can be read on another.

import type { Theme } from "@kasten-slides/wasm";

import { COLOR_TOKENS, type ColorToken, hexOf, luminance } from "../../theme/index.ts";

type Lab = readonly [number, number, number];

const linear = (value: number): number => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);

/** A `#rrggbb` colour in OKLab, where the straight distance between two colours is how different they look. */
function oklab(hex: string): Lab {
  const [r, g, b] = [1, 3, 5].map((at) => linear(Number.parseInt(hex.slice(at, at + 2), 16) / 255)) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

/** How different two `#rrggbb` colours look: 0 is the same, black and white are 1 apart. */
export function apart(a: string, b: string): number {
  const [x, y] = [oklab(a), oklab(b)];
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

/** The contrast of two `#rrggbb` colours, 1 (the same) to 21 (black on white). */
export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** `alpha` of one colour laid over another. */
export function over(top: string, alpha: number, under: string): string {
  if (alpha >= 1) return top;
  const part = (at: number): string => {
    const [a, b] = [top, under].map((hex) => Number.parseInt(hex.slice(at, at + 2), 16)) as [number, number];
    return Math.round(a * alpha + b * (1 - alpha))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${part(1)}${part(3)}${part(5)}`;
}

export interface Candidate {
  token: ColorToken;
  hex: string;
}

/** The tokens of a theme that hold a colour, the one that looks most like `hex` first; of two that are alike the one named first. */
export function nearest(theme: Theme, hex: string): Candidate[] {
  return COLOR_TOKENS.flatMap((token) => {
    const value = hexOf(theme, token);
    return value ? [{ token, hex: value, far: apart(hex, value) }] : [];
  }).sort((a, b) => a.far - b.far);
}

/** What a person calls a theme colour: the names the Theme dialog has. */
export const TOKEN_NAMES: Readonly<Record<ColorToken, string>> = {
  text1: "Text 1",
  text2: "Text 2",
  bg1: "Background 1",
  bg2: "Background 2",
  accent1: "Accent 1",
  accent2: "Accent 2",
  accent3: "Accent 3",
  accent4: "Accent 4",
  accent5: "Accent 5",
  accent6: "Accent 6",
};
