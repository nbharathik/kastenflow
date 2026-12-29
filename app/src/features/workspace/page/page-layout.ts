// A page's own layout: its font, width and text size, as `font: serif`,
// `width: full` and `text: large` in its frontmatter, over the defaults in
// Settings → Pages. A page carries only what differs from the defaults:
// picking the default clears its key. A value set by hand that Kasten does
// not know stays in the file as it is, and the default shows. The same
// header also holds where its links open (`opens`) and how it is drawn
// (`layout`), which have no default to differ from, and for a talk the look
// of its slides (`slides-theme`: a theme's name or a template deck's path),
// and the language it is written in (`language: da`).

import { create } from "zustand";

import { readKeys } from "../../pages/page/page-meta";
import { OPENS } from "../opens";
import type { PageFont, PageWidth, TextSize } from "../prefs";
import { isLanguageCode } from "../../pages/page/language-code";
import type { HeaderKey, PageSession } from "./page-session";

export type LayoutKey = "font" | "width" | "text" | "opens" | "layout";

/** The keys of a page's style, which "Use the default style" clears: the
 * others say how it behaves, not how it looks. */
export const STYLE_KEYS = ["font", "width", "text"] as const;
export type StyleKey = (typeof STYLE_KEYS)[number];

/** The values each key takes, as the core checks them. */
export const LAYOUT_VALUES = {
  font: ["sans", "serif", "mono"],
  width: ["normal", "wide", "full"],
  text: ["small", "normal", "large", "xl"],
  opens: OPENS,
  layout: ["sections", "smart", "talk"],
} as const satisfies Record<LayoutKey, readonly string[]>;

/** The key of the look of a talk's slides; any one line of text is a value. */
export const SLIDES_THEME = "slides-theme";

/** The key of the language a page is written in; its code is the value. */
export const LANGUAGE = "language";

export type PageLayout = { [K in LayoutKey]?: (typeof LAYOUT_VALUES)[K][number] } & { [SLIDES_THEME]?: string; [LANGUAGE]?: string };

export const isLayoutKey = (key: string): key is LayoutKey => Object.hasOwn(LAYOUT_VALUES, key);

/** The layout keys a page's frontmatter sets to a value Kasten knows. */
export function readLayout(prefix: string): PageLayout {
  const { values } = readKeys(prefix);
  const layout: Record<string, string> = {};
  for (const [key, allowed] of Object.entries(LAYOUT_VALUES) as [LayoutKey, readonly string[]][]) {
    const value = values[key];
    if (value !== undefined && allowed.includes(value)) layout[key] = value;
  }
  if (values[SLIDES_THEME]) layout[SLIDES_THEME] = values[SLIDES_THEME];
  if (values[LANGUAGE] && isLanguageCode(values[LANGUAGE])) layout[LANGUAGE] = values[LANGUAGE];
  return layout as PageLayout;
}

export interface LayoutDefaults {
  font: PageFont;
  textSize: TextSize;
  pageWidth: PageWidth;
}

export interface ShownLayout {
  font: PageFont;
  text: TextSize;
  width: PageWidth;
}

/** What a page shows: its own layout, else the defaults. */
export function shownLayout(own: PageLayout, defaults: LayoutDefaults): ShownLayout {
  return {
    font: own.font === undefined ? defaults.font : own.font === "sans" ? "default" : own.font,
    text: own.text ?? defaults.textSize,
    width: own.width ?? defaults.pageWidth,
  };
}

/** The style key's value for showing `shown`, or null when that is the default. */
export function layoutValue(key: StyleKey, shown: ShownLayout, defaults: LayoutDefaults): string | null {
  if (key === "font") return shown.font === defaults.font ? null : shown.font === "default" ? "sans" : shown.font;
  if (key === "text") return shown.text === defaults.textSize ? null : shown.text;
  return shown.width === defaults.pageWidth ? null : shown.width;
}

/** Each open page's own layout, by its session (which follows renames),
 * so the page menu and the page show the same. */
export const usePageLayouts = create<{ of: ReadonlyMap<PageSession, PageLayout> }>()(() => ({ of: new Map() }));

const put = (session: PageSession, layout: PageLayout | null) =>
  usePageLayouts.setState(({ of }) => {
    const next = new Map(of);
    if (layout) next.set(session, layout);
    else next.delete(session);
    return { of: next };
  });

/** Keeps the layout a page opened with, or forgets it with null. */
export const keepLayout = put;

/** Takes in the layout that the page's file says now, but for the keys that are being written here. */
export function takeLayout(session: PageSession, layout: PageLayout): void {
  const own: Record<string, string | undefined> = usePageLayouts.getState().of.get(session) ?? {};
  const next: Record<string, string> = { ...layout };
  for (const key of [...(Object.keys(LAYOUT_VALUES) as LayoutKey[]), LANGUAGE].filter((key) => session.holds(key as HeaderKey))) {
    if (own[key] === undefined) delete next[key];
    else next[key] = own[key];
  }
  put(session, next as PageLayout);
}

/** Sets or clears one key of a page's own layout, and writes it. */
export function setLayout(session: PageSession, key: LayoutKey | typeof SLIDES_THEME | typeof LANGUAGE, value: string | null): void {
  const own: Record<string, string> = { ...usePageLayouts.getState().of.get(session) };
  if (value === null) delete own[key];
  else own[key] = value;
  put(session, own as PageLayout);
  session.editHeader(key, value);
  void session.flush();
}

/** How an open page was drawn (`sections`, `talk`) before it became a smart page: `layout` has one value, so making it smart takes the other out of the file. */
const beforeSmart = new WeakMap<PageSession, string | null>();

export function noteLayoutBeforeSmart(session: PageSession): void {
  const was = usePageLayouts.getState().of.get(session)?.layout;
  if (was !== "smart") beforeSmart.set(session, was ?? null);
}

/** What a smart page's `layout` goes back to; none when it was an ordinary page, or was not made smart here. */
export const layoutBeforeSmart = (session: PageSession): string | null => beforeSmart.get(session) ?? null;
