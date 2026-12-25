// The menu over a talk's slides: the designs, light or dark, and the templates the person keeps.

import { type ThemeCard, themeCards } from "@kasten-slides/wasm";

import type { DeckInfo } from "../../lib/vault/types";
import type { MenuEntry } from "../../shell/Menu";

/** What the row calls the theme `name`: its design, or the template's title. */
export function themeTitle(name: string, templates: readonly DeckInfo[]): string {
  if (name.endsWith(".deck")) return templates.find((one) => one.path === name)?.title ?? name.slice(name.lastIndexOf("/") + 1).replace(/\.deck$/, "");
  return name;
}

/** The version of a design for a light or a dark room; the design itself where it has only one. */
const versionOf = (cards: readonly ThemeCard[], design: string, dark: boolean): string =>
  (cards.find((card) => card.design === design && card.dark === dark) ?? cards.find((card) => card.design === design))?.name ?? design;

export function themeEntries(name: string, templates: readonly DeckInfo[], onPick: (name: string) => void): MenuEntry[] {
  const cards = themeCards();
  const now = cards.find((card) => card.name === name);
  const dark = now?.dark ?? false;
  const row = (card: ThemeCard): MenuEntry => ({ id: card.design, label: card.design, title: card.about, checked: now?.design === card.design, onSelect: () => onPick(versionOf(cards, card.design, dark)) });
  const designs = cards.filter((card, i) => cards.findIndex((other) => other.design === card.design) === i);
  const both = now !== undefined && cards.some((card) => card.design === now.design && card.dark !== now.dark);
  return [
    ...designs.filter((card) => !card.earlier).map(row),
    "divider",
    { id: "dark-slides", label: "Dark slides", checked: dark, disabled: !both, onSelect: () => now && onPick(versionOf(cards, now.design, !dark)) },
    { heading: "Earlier designs" },
    ...designs.filter((card) => card.earlier).map(row),
    ...(templates.length > 0 ? [{ heading: "My templates" }, ...templates.map((one): MenuEntry => ({ id: one.path, label: one.title, checked: one.path === name, onSelect: () => onPick(one.path) }))] : []),
  ];
}
