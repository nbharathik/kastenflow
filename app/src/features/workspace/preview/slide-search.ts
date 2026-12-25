// Finding slides in the browser preview: the words of every slide, read from the decks' text at each search. Inside the app the core keeps
// them in its index (kasten-core's deck/words.rs and index/slides.rs), which ranks better and holds hundreds of decks; what is found is the same.

import type { DeckHits, SlideHas, SlideHit, SlideQuery, SlidesFound, TextRange } from "../../../lib/vault/types";

type Json = Record<string, unknown>;

const list = (value: unknown): Json[] => (Array.isArray(value) ? (value as Json[]) : []);
const words = (value: unknown): string => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");

interface Words {
  title: string;
  text: string;
  notes: string;
  has: SlideHas[];
  /** The same for slides that say and show the same. */
  same: string;
}

/** The words of a slide of a deck's JSON, and what it has on it (deck/words.rs). */
export function wordsOfSlide(slide: Json): Words {
  const has = new Set<SlideHas>();
  const lines: string[] = [];
  const shown: unknown[] = [(slide.background as Json | null | undefined)?.image];
  const said = (holder: unknown): string =>
    words(
      list((holder as Json | null | undefined)?.paragraphs)
        .map((paragraph) =>
          list(paragraph.runs)
            .map((run) => {
              if (run.math === true) has.add("formula");
              return run.field || typeof run.t !== "string" ? "" : run.t;
            })
            .join(""),
        )
        .join("\n"),
    );
  const elements = list(slide.elements);
  const spoken = elements.filter((e) => (e.type === "text" || e.type === "shape") && said(e.text) !== "");
  const titled = spoken.find((e) => ["title", "quote", "number"].includes(String(e.placeholder))) ?? spoken[0];
  const read = (e: Json): void => {
    shown.push(e.src, e.series, e.preview, e.poster);
    if (e.type === "group") list(e.children).forEach(read);
    if (e.type === "table") has.add("table");
    if (e.type === "chart") has.add("chart");
    if (e.type === "math") has.add("formula");
    if (e.type === "image") has.add(/\.animation\.svg$/i.test(String(e.src).replace(/[?#].*$/, "")) ? "animation" : "picture");
    const axes = ((e.spec as Json | undefined)?.encoding ?? {}) as Record<string, Json | undefined>;
    lines.push(
      e === titled ? "" : said(e.text),
      said(e.label),
      ...[e.title, axes.x?.title, axes.y?.title, e.latex, e.code, e.url, e.caption, e.data, e.label].map(words),
      ...list(e.series).map((series) => words(series.name)),
      ...(Array.isArray(e.categories) ? e.categories : []).map(words),
      ...list(e.rows).map((row) => list(row.cells).map((cell) => said(cell.text)).join(" ")),
      ...list(e.messages).map((message) => words(message.text)),
      ...list(e.cards).flatMap((card) => [words(card.title), words(card.body)]),
      ...(Array.isArray(e.keys) ? e.keys : []).map(words),
      words(e.alt),
    );
  };
  elements.forEach(read);
  if ((slide.background as Json | null | undefined)?.image) has.add("picture");
  const order: SlideHas[] = ["chart", "picture", "formula", "table", "animation"];
  const all = { title: titled ? said(titled.text) : "", text: lines.filter(Boolean).join(" "), notes: words(slide.notes), has: order.filter((kind) => has.has(kind)) };
  return { ...all, same: JSON.stringify([all, shown]) };
}

/** Where a word of `wanted` begins a word of `text`, up to that word's end. */
function rangesIn(text: string, wanted: readonly string[]): TextRange[] {
  const out: TextRange[] = [];
  for (const match of text.matchAll(/[\p{L}\p{N}]+/gu)) {
    if (wanted.some((word) => match[0].toLowerCase().startsWith(word))) out.push([match.index, match.index + match[0].length]);
  }
  return out;
}

/** The words around the first one found, with where the found ones stand. */
function around(text: string, wanted: readonly string[]): { snippet: string; ranges: TextRange[] } {
  const first = rangesIn(text, wanted)[0];
  let from = first ? Math.max(0, first[0] - 40) : 0;
  if (from > 0) from = text.indexOf(" ", from) + 1;
  const cut = text.slice(from, from + 100);
  const snippet = `${from > 0 ? "…" : ""}${cut}${from + cut.length < text.length ? "…" : ""}`;
  return { snippet, ranges: rangesIn(snippet, wanted) };
}

/** The slides `ask` finds in `decks`, the deck with the best slide first. */
export function findSlides(decks: readonly { path: string; title: string; project: string | null; modified: number; text: string }[], ask: SlideQuery): SlidesFound {
  const wanted = ask.query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  if (wanted.length === 0 && ask.query.trim()) return { decks: [], total: 0, waiting: 0 };
  const found: { deck: DeckHits; slide: SlideHit; score: number; same: string }[] = [];
  for (const { text, ...deck } of decks) {
    if (deck.path === ask.except) continue;
    if (ask.project && deck.project?.toLowerCase() !== ask.project.toLowerCase()) continue;
    let slides: Json[];
    try {
      slides = list((JSON.parse(text) as Json).slides);
    } catch {
      continue;
    }
    const hits: DeckHits = { ...deck, of: slides.length, slides: [] };
    slides.forEach((slide, at) => {
      const said = wordsOfSlide(slide);
      if (!(ask.has ?? []).every((kind) => said.has.includes(kind))) return;
      const places = [said.title, said.text, said.notes, deck.title];
      const holds = (word: string, among: readonly string[]) => among.some((place) => rangesIn(place, [word]).length > 0);
      if (!wanted.every((word) => holds(word, places))) return;
      if (wanted.length > 0 && !wanted.some((word) => holds(word, places.slice(0, 3)))) return;
      const inNotes = wanted.length > 0 && rangesIn(said.text, wanted).length === 0 && rangesIn(said.notes, wanted).length > 0;
      const score = wanted.filter((word) => holds(word, [said.title])).length * 10 + wanted.filter((word) => holds(word, [said.text])).length;
      found.push({ deck: hits, score, same: said.same, slide: { id: String(slide.id ?? ""), number: at + 1, title: said.title, titleRanges: rangesIn(said.title, wanted), ...around(inNotes ? said.notes : said.text, wanted), inNotes, has: said.has, copies: [] } });
    });
  }
  found.sort((a, b) => b.score - a.score);
  // Slides that say and show the same are one, at the place of the best of them: the newest, which names the others.
  const kinds = [...new Set(found.map((hit) => hit.same))].map((same) => found.filter((hit) => hit.same === same).sort((a, b) => b.deck.modified - a.deck.modified));
  const out: DeckHits[] = [];
  for (const [{ deck, slide }, ...rest] of kinds.slice(0, ask.limit ?? 60) as [(typeof found)[number], ...typeof found][]) {
    if (!out.includes(deck)) out.push(deck);
    deck.slides.push({ ...slide, copies: rest.map((copy) => ({ path: copy.deck.path, deckTitle: copy.deck.title, modified: copy.deck.modified, of: copy.deck.of, id: copy.slide.id, number: copy.slide.number })) });
  }
  return { decks: out, total: kinds.length, waiting: 0 };
}
