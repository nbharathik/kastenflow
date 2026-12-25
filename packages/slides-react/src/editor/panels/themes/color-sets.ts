// Three quiet sets of colours for a theme: its own, and those of two other designs for the same kind of room (light or dark paper). The
// designs' colours are made to be read and to go together, so none is made up here.

import type { Colors } from "@kasten-slides/wasm";

import { COLOR_TOKENS, luminance } from "../../../theme/color.ts";
import type { ThemeChoice } from "../format/themes.ts";

export interface ColorSet {
  /** The theme the colours are of. */
  name: string;
  colors: Pick<Colors, (typeof COLOR_TOKENS)[number]>;
}

/** What WCAG asks of text. */
const ENOUGH = 4.5;

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Whether the words of a deck in these colours, and the accent they are picked out in, can be read on both backgrounds. */
export const isReadable = ({ text1, text2, accent1, bg1, bg2 }: Colors): boolean => [text1, text2, accent1].every((ink) => [bg1, bg2].every((paper) => contrast(ink, paper) >= ENOUGH));

/** Where a colour is on the wheel, in degrees. */
function hueOf(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
  return (Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b) * 180) / Math.PI;
}

/** How far apart two accents are on the wheel, 0 to 180. */
function apart(a: Colors, b: Colors): number {
  const turn = Math.abs(hueOf(a.accent1) - hueOf(b.accent1)) % 360;
  return Math.min(turn, 360 - turn);
}

const isDark = (colors: Colors): boolean => luminance(colors.bg1) <= 0.18;

const setOf = (name: string, colors: Colors): ColorSet => ({ name, colors: Object.fromEntries(COLOR_TOKENS.map((token) => [token, colors[token]])) as ColorSet["colors"] });

/** The sets for the theme `own`: the two others have accents as unlike its own, and each other's, as there are. */
export function colorSets(choices: readonly ThemeChoice[], own: ThemeChoice): ColorSet[] {
  if (!own.colors) return [];
  const mine = own.colors;
  const picked: { name: string; colors: Colors }[] = [{ name: own.name, colors: mine }];
  const others = choices.flatMap(({ name, earlier, colors }) => (!earlier && name !== own.name && colors && isDark(colors) === isDark(mine) && isReadable(colors) ? [{ name, colors }] : []));
  const distance = (colors: Colors) => Math.min(...picked.map((set) => apart(set.colors, colors)));
  while (picked.length < 3 && others.length > 0) {
    const next = others.reduce((best, other) => (distance(other.colors) > distance(best.colors) ? other : best));
    others.splice(others.indexOf(next), 1);
    picked.push(next);
  }
  return picked.map((set) => setOf(set.name, set.colors));
}

/** Whether a deck has these colours now. */
export const hasColors = (set: ColorSet, colors: Colors): boolean => COLOR_TOKENS.every((token) => set.colors[token].toLowerCase() === colors[token].toLowerCase());
