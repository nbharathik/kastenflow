// The page's colours as Word writes them, six digits without a mark. A Word file is for paper and for editing: always the light theme.

import type { Color } from "@kastenflow/web-viewer/render";

import { PALETTES } from "../html/palette";

const { light } = PALETTES;
const digits = (color: string): string => color.replace("#", "").toUpperCase();
const all = (set: Record<Color, string>): Record<Color, string> => Object.fromEntries(Object.entries(set).map(([name, color]) => [name, digits(color)])) as Record<Color, string>;

export const INK = digits(light.ink);
export const MUTED = digits(light.muted);
export const LINK = digits(light.accent);
export const WELL = digits(light.panel);
export const CODE = digits(light.code);
/** These two are see-through in the app; here they are what that comes to on white paper. */
export const LINE = "DDDCD9";
export const CODE_WELL = "E8E7E6";

export const TEXT = all(light.text);
export const HIGHLIGHT = all(light.highlight);
/** Behind a callout. */
export const TONE = all(light.tone);
