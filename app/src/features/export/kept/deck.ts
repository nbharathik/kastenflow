// The same for a deck: what each way out keeps of everything a slide can hold. The engine's own list of elements is the key, so the
// compiler asks for a row when a new element comes.

import type { Element } from "@kasten-slides/wasm";

import type { Kept } from "./page";

export const DECK_WAYS = {
  pdf: "PDF and print",
  pptx: "PowerPoint",
  png: "Pictures",
  html: "Web page",
  outline: "Outline",
} as const;
export type DeckWay = keyof typeof DECK_WAYS;

export interface DeckRow {
  label: string;
  ways: Readonly<Record<DeckWay, Kept>>;
}

/** On a PDF and in a picture everything is drawn as it is on the slide; a PDF's words can be found and copied. */
const row = (label: string, pptx: Kept, outline: Kept, but: Partial<Record<DeckWay, Kept>> = {}): DeckRow => ({ label, ways: { pdf: "itself", pptx, png: "itself", html: "itself", outline, ...but } });

export const DECK_KINDS: Readonly<Record<Element["type"], DeckRow>> = {
  text: row("Text", "itself", "itself"),
  shape: row("Shapes", "itself", ["words", "the words in it"]),
  line: row("Lines", "itself", ["words", "nothing to read"]),
  connector: row("Connectors", "itself", ["words", "nothing to read"]),
  image: row("Pictures", "itself", ["words", "its description"]),
  group: row("Groups", "itself", "itself"),
  table: row("Tables", "itself", "itself"),
  chart: row("Charts", ["itself", "a chart to edit"], ["simpler", "its numbers"]),
  code: row("Code", ["itself", "text in its colours"], "itself"),
  math: row("Formulas", ["picture", "its TeX as the description"], ["itself", "as TeX"]),
  chat: row("Chats", ["simpler", "shapes with their words"], ["simpler", "who says what"]),
  "token-probs": row("Next-word chances", ["simpler", "shapes with their words"], ["simpler", "its numbers"]),
  "card-grid": row("Cards", ["simpler", "shapes with their words"], "itself"),
  citation: row("Citations", ["simpler", "its words"], "itself"),
  "step-label": row("Step labels", ["simpler", "its words"], "itself"),
  embed: row("Web pages", ["picture", "its picture or title, with a link"], ["words", "its title and link"], { pdf: ["picture", "its picture or title, with a link"], png: ["picture", "its picture or title"] }),
  video: row("Video", ["picture", "its first picture, with a link"], ["words", "its title and link"], { pdf: ["picture", "its first picture, with a link"], png: ["picture", "its first picture"] }),
  audio: row("Sound", ["picture", "its sign and title"], ["words", "its title"], { pdf: ["picture", "its sign and title"], png: ["picture", "its sign and title"] }),
  timer: row("Timers", ["simpler", "the time it starts with"], ["words", "the time it starts with"], { pdf: ["simpler", "the time it starts with"], png: ["simpler", "the time it starts with"] }),
  qr: row("QR codes", "picture", ["words", "its address"]),
  raw: row("Things from PowerPoint the app only keeps", "itself", ["words", "its words"], { pdf: "picture", png: "picture", html: "picture" }),
};
