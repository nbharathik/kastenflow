// Which fonts and sizes are the deck's own, and what one that is not becomes.

import type { Paragraph, Run, Theme } from "@kasten-slides/wasm";

import { textStyleOf } from "../../text/text-style.ts";
import { fontStack } from "../../theme/index.ts";

export type FontRole = "heading" | "body" | "code";
const ROLES: readonly FontRole[] = ["heading", "body", "code"];
const isRole = (font: string): font is FontRole => (ROLES as readonly string[]).includes(font);

/** Fonts whose letters are signs: in another font the words would become other words. */
const SIGNS = /wingdings|webdings|dingbats|symbol|emoji|icons?\b|awesome/i;

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

/** The role a font stands for in this theme: itself, the theme's font of that name, else none. */
function roleOf(theme: Theme, font: string, first: FontRole): FontRole | null {
  if (isRole(font)) return font;
  return [first, ...ROLES].find((role) => same(theme.fonts[role].family, font)) ?? null;
}

/** The role of the words of a paragraph, from its text style. */
export const paragraphRole = (theme: Theme, base: string, paragraph: Paragraph): FontRole => roleOf(theme, textStyleOf(theme, base, paragraph).font, "body") ?? "body";

export interface Change<T> {
  /** What is written: a role or a size, or null to leave it to the text style. */
  write: T | null;
  /** What it comes to, for a person. */
  shows: T;
}

/** What the font of a run becomes; null when it is the theme's already or must stay. */
export function fontFor(theme: Theme, role: FontRole, run: Run): Change<string> | null {
  const font = run.font?.trim();
  if (!font || isRole(font) || run.math || SIGNS.test(font)) return null;
  const own: FontRole = run.code ? "code" : role;
  // Words in a typewriter face stay in one.
  const mono = own === "code" || fontStack(theme, font).endsWith("monospace");
  const to = roleOf(theme, font, own) ?? (mono ? "code" : own);
  return { write: to === own ? null : to, shows: theme.fonts[to].family };
}

const sizes = new WeakMap<Theme, Map<FontRole, number[]>>();

/** The sizes the theme sets words of a role in, those of the lower list levels too, from small to large. */
function sizesOf(theme: Theme, role: FontRole): number[] {
  let known = sizes.get(theme);
  if (!known) {
    known = new Map();
    for (const style of Object.values(theme.textStyles)) {
      const at = roleOf(theme, style.font, "body") ?? "body";
      known.set(at, [...(known.get(at) ?? []), style.size, ...(style.levels ?? [])]);
    }
    for (const list of known.values()) list.sort((a, b) => a - b);
    sizes.set(theme, known);
  }
  return known.get(role) ?? [];
}

const equal = (a: number, b: number): boolean => Math.abs(a - b) < 0.01;

/** What a size becomes: `own` is the size its words have when they name none. Null when it is one of the theme's for the role. */
export function sizeFor(theme: Theme, role: FontRole, own: number, size: number | null | undefined): Change<number> | null {
  if (size == null || !Number.isFinite(size) || size <= 0) return null;
  if (equal(size, own)) return { write: null, shows: own };
  const list = sizesOf(theme, role);
  if (list.some((one) => equal(one, size))) return null;
  // By how many times larger or smaller; of two as near, the smaller, which always fits.
  const to = [own, ...list].sort((a, b) => a - b).reduce((best, one) => (Math.abs(Math.log(one / size)) < Math.abs(Math.log(best / size)) - 1e-9 ? one : best));
  return { write: equal(to, own) ? null : to, shows: to };
}
