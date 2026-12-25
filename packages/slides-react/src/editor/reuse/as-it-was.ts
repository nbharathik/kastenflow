// A slide that looks in another deck as it did in its own: the colours, fonts and sizes it took from its theme, the boxes it took from its
// layout, and what the theme drew behind it are written on the slide, as ordinary elements a person can go on editing.

import { type ChartEl, type Deck, type Element, type Layout, type Slide, type Theme, citationOrder, expandComposite } from "@kasten-slides/wasm";

import { footerElements } from "../../render/footer.ts";
import { LABEL_STYLE } from "../../render/label-box.ts";
import { centeredText, isBlankText } from "../../render/text-props.ts";
import { boxOf, hexOf, isColorToken, isDarkTheme, layoutOf, placeholderOf } from "../../theme/index.ts";
import { bakeTable, bakeText, inkOf } from "./bake-text.ts";

/** The parts of a talk whose words are all in what they are drawn with: they become a group of shapes and text boxes that keep the old look. */
const DRAWN = new Set(["chat", "token-probs", "card-grid"]);
/** Fields that hold a colour: a name of the theme's, or a colour of its own. */
const COLORS = new Set(["color", "highlight", "bulletColor"]);
/** What is kept to the letter. */
const LETTER = new Set(["source", "generator", "xml", "pptx", "code", "latex", "origin"]);

/** The same value with every colour the theme names written out. */
function withInk<T>(theme: Theme, value: T, key = ""): T {
  if (typeof value === "string") return (COLORS.has(key) && isColorToken(value) ? inkOf(theme, value) : value) as T;
  if (Array.isArray(value)) return value.map((item) => withInk(theme, item)) as T;
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, LETTER.has(name) ? inner : withInk(theme, inner, name)])) as T;
}

/** `text2` at a strength on the paper, as the engine mixes the greys of a chart. */
function grey(theme: Theme, strength: number): string {
  const [ink, paper] = [hexOf(theme, "text2") ?? "#000000", hexOf(theme, "bg1") ?? "#ffffff"];
  const part = (hex: string, at: number): number => Number.parseInt(hex.slice(at, at + 2), 16);
  return `#${[1, 3, 5].map((at) => Math.round(part(ink, at) * strength + part(paper, at) * (1 - strength)).toString(16).padStart(2, "0")).join("")}`;
}

/** What a chart says, in words: its numbers stay with the shapes it is drawn as. */
const chartInWords = (chart: ChartEl): string =>
  [chart.alt || chart.title || "Chart", ...chart.series.map((series) => `${series.name}: ${series.values.map((value, i) => `${chart.categories[i] ?? series.x?.[i] ?? ""} ${value}`.trim()).join(", ")}`)].join(". ");

/** A chart whose series each name the colour they are drawn in. It stays a chart, with its numbers; a pie's slices have no colours of their own to name. */
function bakeChart(theme: Theme, chart: ChartEl): ChartEl {
  const several = chart.series.length > 1;
  const first = several ? (chart.spec?.highlight ?? 0) : 0;
  const greys = [0.72, 0.4].map((strength) => grey(theme, strength));
  const calm = theme.parts === "calm" && chart.series.length <= 3;
  return { ...chart, series: chart.series.map((series, i) => ({ ...series, color: series.color ?? (calm ? (i === first ? "accent1" : (greys.shift() ?? "text2")) : `accent${(i % 6) + 1}`) })) };
}

interface Was {
  theme: Theme;
  layout: string;
  /**
   * The slide goes from a light theme to a dark one or the other way. What takes the colour of its words from the theme, with no way to
   * name another, could then not be read, so it is written out as the shapes and words it is drawn with.
   */
  turned: boolean;
  /** The numbers the deck gives the works it cites. */
  order: readonly string[];
}

/** The element as the group of shapes and words it is drawn with; itself when it cannot be drawn. */
function drawnOut(was: Was, element: Element): Element {
  const group = expandComposite(was.theme, was.layout, element, was.order);
  return group ? bake(was, group) : element;
}

function bake(was: Was, element: Element): Element {
  const { theme, layout } = was;
  const box = boxOf(theme, layout, element);
  const at = box ? { ...element, ...box } : element;
  const slot = placeholderOf(theme, layout, element);
  switch (at.type) {
    case "text":
      return { ...at, text: bakeText(theme, slot?.style ?? "body", at.text, slot?.valign ?? "top") };
    case "shape":
      return at.text ? { ...at, text: bakeText(theme, slot?.style ?? "body", at.text, slot?.valign ?? "middle") } : at;
    case "table":
      return box ? { ...at, ...bakeTable(theme, at, box) } : at;
    case "group":
      return { ...at, children: at.children.map((child) => bake(was, child)) };
    case "line":
    case "connector": {
      const line = at.style?.stroke ? at : { ...at, style: { ...at.style, stroke: { color: "text1", width: 1.5 } } };
      return line.type === "connector" && line.label ? { ...line, label: bakeText(theme, LABEL_STYLE, centeredText(line.label), "middle") } : line;
    }
    case "math":
      return { ...at, color: at.color ?? "text1" };
    case "code":
      return { ...at, fontSize: at.fontSize ?? theme.textStyles.code?.size ?? 16 };
    case "chart":
      return was.turned ? drawnOut(was, { ...at, alt: chartInWords(at) }) : { ...at, ...bakeChart(theme, at) };
    case "citation":
      return was.turned ? drawnOut(was, at) : at;
    default:
      return DRAWN.has(at.type) ? drawnOut(was, at) : at;
  }
}

/** A slot nobody filled: the old deck asked for something there, and there is nothing in it to bring. */
const isEmptySlot = (element: Element): boolean => element.placeholder != null && ((element.type === "text" && isBlankText(element.text)) || (element.type === "image" && element.src.trim() === ""));

const eachRun = (element: Element, change: (field: string) => string | null): Element => {
  if (element.type === "group") return { ...element, children: element.children.map((child) => eachRun(child, change)) };
  if ((element.type !== "text" && element.type !== "shape") || !element.text) return element;
  const paragraphs = element.text.paragraphs.map((paragraph) => ({
    ...paragraph,
    runs: paragraph.runs.map((run) => {
      const words = run.field ? change(run.field) : null;
      if (words === null) return run;
      const { field: _field, ...plain } = run;
      return { ...plain, t: words };
    }),
  }));
  return { ...element, text: { ...element.text, paragraphs } } as Element;
};

const saysNumber = (element: Element): boolean => {
  let says = false;
  eachRun(element, (field) => {
    says ||= field === "slideNumber";
    return null;
  });
  return says;
};

/** The title of the section a slide is in; nothing when it is in none. */
function sectionOf(deck: Deck, slide: Slide): string {
  const titles = new Map((deck.sections ?? []).map((section) => [section.startsAt, section.title]));
  for (let at = deck.slides.findIndex((other) => other.id === slide.id); at >= 0; at--) {
    const title = titles.get(deck.slides[at]!.id);
    if (title !== undefined) return title;
  }
  return "";
}

/** What the theme and the layout drew on the slide under its own elements, named so that no id is there twice. */
function behind(deck: Deck, layout: Layout | undefined): Element[] {
  const drawn = [...(layout?.hideMaster ? [] : (deck.theme.master ?? [])).map((element) => ["master", element] as const), ...(layout?.elements ?? []).map((element) => ["layout", element] as const)];
  return drawn.filter(([, element]) => deck.present.slideNumbers || !saysNumber(element)).map(([from, element]) => renamed(element, `${from}-`));
}

function renamed(element: Element, prefix: string): Element {
  const named = { ...element, id: prefix + element.id };
  if (named.type === "group") return { ...named, children: named.children.map((child) => renamed(child, prefix)) };
  if (named.type === "connector") return { ...named, from: named.from && { ...named.from, el: prefix + named.from.el }, to: named.to && { ...named.to, el: prefix + named.to.el } };
  return named;
}

/**
 * The slide of `deck` with its look written on it, for a deck of the theme `into`. It asks for a layout that draws nothing (see `take.ts`). Its words, steps and notes are
 * the same; its elements keep the names of their slots, so that a person can still put it in this deck's look later. A chart stays a chart, unless its words could not be read there.
 */
export function asItWas(deck: Deck, slide: Slide, into: Theme, today = new Date()): Slide {
  const { theme } = deck;
  const layout = layoutOf(theme, slide.layout);
  const says = (field: string): string | null => (field === "deckTitle" ? deck.title : field === "sectionTitle" ? sectionOf(deck, slide) : null);
  const under = behind(deck, layout).map((element) => eachRun(element, says));
  const over = footerElements(deck, slide, today).map((element) => ({ ...element, locked: false }));
  const elements = [...under, ...slide.elements.filter((element) => !isEmptySlot(element)).map((element) => eachRun(element, says)), ...over];
  const background = slide.background ?? layout?.background;
  const was: Was = { theme, layout: slide.layout, turned: isDarkTheme(theme) !== isDarkTheme(into), order: citationOrder(deck) };
  const transition = slide.transition ?? deck.present.transition;
  return withInk(theme, {
    ...slide,
    elements: elements.map((element) => bake(was, element)),
    background: { ...background, color: background?.color ?? "bg1" },
    // The footer is on the slide as words: this deck's own is not to be written over it.
    footer: { hidden: true },
    ...(transition ? { transition } : {}),
  });
}
