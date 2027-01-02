// What each way out of the app keeps of a page, kind by kind. `docs/exports.md` is written from this table, and `kept.test.ts` checks
// it: that no kind of block is missing, and that the words of every kind really are in the files. A new kind of block gets its row
// here, its line in `fixtures/exports/everything.md` and, when it is a live thing, its answer in `../stills/`.

import type { Block, Inline } from "@kastenflow/web-viewer/render";

import type { ThingKind } from "../stills/registry";

/**
 * How a kind comes out. `itself`: as what it is. `simpler`: as something plainer that says the same. `picture`: as a sharp picture
 * with its description. `words`: its name and what it is, with a link where there is somewhere to go. `left`: left out, which is said
 * before the file or the site is made.
 */
export type How = "itself" | "simpler" | "picture" | "words" | "left";
/** How, and what it becomes in a few words where that is not plain. */
export type Kept = How | readonly [How, string];

export const PAGE_WAYS = {
  pdf: "PDF and print",
  word: "Word",
  html: "Web page",
  markdown: "Markdown",
  published: "Published page",
  phone: "Phone",
  copy: "Copied",
} as const;
export type PageWay = keyof typeof PAGE_WAYS;

export interface PageRow {
  label: string;
  /** What of the page's tree it covers. */
  blocks?: readonly Block["type"][];
  inline?: readonly Inline["type"][];
  thing?: ThingKind;
  /** The entries of the slash menu that make it. */
  slash: readonly string[];
  /** A word of the fixture page that stands in this kind and nowhere else: every file must hold it. */
  probe: string;
  ways: Readonly<Record<PageWay, Kept>>;
}

const all = (how: Kept, but: Partial<Record<PageWay, Kept>> = {}): PageRow["ways"] => ({ pdf: how, word: how, html: how, markdown: how, published: how, phone: how, copy: how, ...but });
const plain = (words: string): Kept => ["simpler", words];

/** The widgets of the slash menu. */
const WIDGETS = ["ask-block", "counter", "progress", "clock", "countdown", "timer", "habit", "button", "task-list", "page-list", "live-number", "chart", "calculator", "form"] as const;

export const PAGE_KINDS = {
  text: { label: "Text, bold, italic, underlined, struck out", blocks: ["paragraph"], inline: ["text", "strong", "em", "del", "u", "break"], slash: ["text"], probe: "Plainwords", ways: all("itself") },
  colour: { label: "Colours and highlights", inline: ["color"], slash: ["colour"], probe: "Tintedwords", ways: all("itself", { markdown: plain("the words") }) },
  heading: { label: "Headings", blocks: ["heading"], slash: ["h1", "h2", "h3"], probe: "Headingwords", ways: all("itself") },
  list: { label: "Lists", blocks: ["list"], slash: ["bullet", "numbered"], probe: "Listwords", ways: all("itself") },
  todo: { label: "To-dos", slash: ["todo"], probe: "Todowords", ways: all("itself") },
  quote: { label: "Quotes", blocks: ["quote"], slash: ["quote"], probe: "Quotewords", ways: all("itself") },
  callout: { label: "Callouts", blocks: ["callout"], slash: ["callout"], probe: "Calloutwords", ways: all("itself") },
  toggle: { label: "Toggles", blocks: ["toggle"], slash: ["toggle"], probe: "Togglewords", ways: all("itself", { pdf: plain("open, with all its text"), word: plain("its title in bold, then its text") }) },
  columns: { label: "Columns", blocks: ["columns"], slash: ["columns-2", "columns-3"], probe: "Columnwords", ways: all("itself", { markdown: plain("one after the other"), copy: plain("one after the other") }) },
  table: { label: "Tables", blocks: ["table"], slash: ["table"], probe: "Tablewords", ways: all("itself") },
  divider: { label: "Dividers", blocks: ["rule"], slash: ["divider"], probe: "", ways: all("itself") },
  code: { label: "Code", blocks: ["code"], inline: ["code"], slash: ["code"], probe: "Codewords", ways: all("itself") },
  formula: { label: "Formulas", blocks: ["math"], inline: ["math"], slash: ["math", "inline-equation"], probe: "", ways: all("itself", { word: ["itself", "real Word formulas"], markdown: ["itself", "as TeX"], copy: ["itself", "as TeX"] }) },
  picture: { label: "Pictures and their captions", blocks: ["figure"], inline: ["picture"], slash: ["image"], probe: "Captionwords", ways: all("itself", { markdown: ["itself", "a file beside the text"], published: ["itself", "without a program in it"], copy: ["words", "its description elsewhere, the picture in another page"] }) },
  link: { label: "Web links and bookmarks", blocks: ["bookmark"], inline: ["link"], slash: [], probe: "Bookmarkwords", ways: all("itself") },
  mention: { label: "Links to pages", blocks: ["page"], inline: ["mention"], slash: ["link", "page"], probe: "Mentionwords", ways: all(["itself", "a link when that page comes along, else its name"], { phone: "itself", copy: "words" }) },
  footnote: { label: "Footnotes", inline: ["footnote"], slash: [], probe: "Footnotewords", ways: all("itself", { copy: plain("their text at the end") }) },
  citation: { label: "Citations", inline: ["cite"], slash: ["citation"], probe: "Citedauthor", ways: all(["simpler", "(Author, year)"], { copy: ["itself", "its key"] }) },
  embed: { label: "A page shown in a page", blocks: ["embed"], slash: ["embed"], probe: "Embeddedwords", ways: all(plain("its text, as it is that day"), { phone: "itself", copy: "words" }) },
  database: { label: "Views of a database", thing: "database", slash: ["table-view", "kanban-view", "list-view", "gallery-view", "calendar-view", "chart-view", "database"], probe: "Rowwords", ways: all(plain("a table of its rows; a chart as a picture with its numbers"), { phone: "words", copy: "words", published: "left" }) },
  view: { label: "Views of a project, and parts of Home", thing: "view", slash: [], probe: "Viewwords", ways: all(plain("a list or a table of a project’s rows; a part of Home is named"), { phone: "words", copy: "words", published: "left" }) },
  pages: { label: "Views of picked pages", slash: ["pages-view"], probe: "Pickedwords", ways: all(plain("a list of links to the pages")) },
  board: { label: "Whiteboards", thing: "board", slash: ["board"], probe: "Boardtitle", ways: all("picture", { phone: "words", copy: "words", published: "left" }) },
  deck: { label: "Decks", thing: "deck", slash: ["deck"], probe: "Decktitle", ways: all("picture", { phone: "words", copy: "words", published: "left" }) },
  diagram: { label: "Diagrams", thing: "diagram", slash: ["diagram"], probe: "Diagramtitle", ways: all("picture", { phone: "words", copy: "words" }) },
  smart: { label: "Smart pages and blocks", thing: "smart", slash: ["smart-block"], probe: "Smartwords", ways: all(plain("its title and its notes"), { phone: "words", copy: "words", published: "left" }) },
  animation: { label: "Living animations", slash: ["animation", "ask-animation", "write-animation"], probe: "An animation", ways: all("picture") },
  widget: { label: "Widgets", slash: WIDGETS, probe: "Widgetwords", ways: all(plain("its words and numbers; a live list or number, its name")) },
  file: { label: "PDFs, sound, video and other files", thing: "file", slash: ["file"], probe: "Filewords", ways: all("words", { published: "left" }) },
  html: { label: "HTML the app does not draw", blocks: ["raw"], inline: ["raw"], slash: [], probe: "Rawwords", ways: all(plain("its words"), { phone: plain("as written"), copy: "itself", published: "left" }) },
} satisfies Record<string, PageRow>;

export type PageKindName = keyof typeof PAGE_KINDS;

/** Entries of the slash menu that make no kind of block of their own. */
export const NO_KIND: Readonly<Record<string, string>> = {
  "ask-ai": "writes blocks of the kinds above",
  "continue-ai": "writes blocks of the kinds above",
  "summarize-ai": "writes blocks of the kinds above",
  template: "fills the page with blocks of the kinds above",
  "smart-page": "a way to show the page's own sections",
};

type Covered<K extends "blocks" | "inline", T> = Exclude<T, { [N in PageKindName]: (typeof PAGE_KINDS)[N] extends { readonly [P in K]: readonly (infer B)[] } ? B : never }[PageKindName]>;
/** The compiler says here when the tree has a kind of block or of text that no row covers. */
export const EVERY_BLOCK: Covered<"blocks", Block["type"]> extends never ? true : never = true;
export const EVERY_INLINE: Covered<"inline", Inline["type"]> extends never ? true : never = true;
export const EVERY_THING: Exclude<ThingKind, { [N in PageKindName]: (typeof PAGE_KINDS)[N] extends { readonly thing: infer T } ? T : never }[PageKindName]> extends never ? true : never = true;
