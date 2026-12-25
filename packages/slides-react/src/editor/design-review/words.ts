// Whether a slide still says what it said: the words and numbers of two versions of it compared as they stand, wherever on the slide
// they are now. A new design may set a list as steps or a table as a chart; it may not lose a word, add one or change a number.
// Pure, and careful the plain way round: what it cannot tell is the same counts as changed.

import type { Element, Slide } from "@kasten-slides/wasm";

export interface WordChange {
  /** Words and numbers that were there and are not any more, as they were written. */
  gone: string[];
  /** Words and numbers that were not there. */
  added: string[];
  /** Pictures, films and links to pages that are not on the slide any more. */
  pictures: string[];
}

/** What a slide says: its texts, the numbers of its charts, and the files and addresses it shows. */
interface Said {
  texts: string[];
  numbers: number[];
  files: string[];
}

type Paragraphs = { paragraphs: readonly { runs: readonly { t: string; field?: string | null }[] }[] };

function saidIn(element: Element, said: Said): void {
  const text = (value: string | null | undefined): void => void (value && said.texts.push(value));
  // A field (the slide's number, the date) writes itself.
  const rich = (value: Paragraphs | null | undefined): void => value?.paragraphs.forEach((p) => text(p.runs.map((run) => (run.field ? "" : run.t)).join("")));
  const file = (value: string | null | undefined): void => void (value && said.files.push(value));
  switch (element.type) {
    case "text":
    case "shape":
      return rich(element.text);
    case "connector":
      return rich(element.label);
    case "group":
      return element.children.forEach((child) => saidIn(child, said));
    case "table":
      return element.rows.forEach((row) => row.cells.forEach((cell) => rich(cell.text)));
    case "chart": {
      const { x, y } = element.spec?.encoding ?? {};
      const percent = [x?.format, y?.format].some((format) => format?.includes("%"));
      [element.title, ...element.categories, x?.title, y?.title].forEach(text);
      // Of a number's pattern only its signs are said: `$#,##0` writes a dollar.
      [x?.format, y?.format].forEach((format) => text(format?.replace(/[^%‰€$£¥]/g, "")));
      for (const series of element.series) {
        text(series.name);
        // 0.42 written as `0%` is read as 42%.
        said.numbers.push(...series.values.map((value) => (percent ? value * 100 : value)), ...(series.x ?? []));
      }
      return;
    }
    case "code":
      return text(element.code);
    case "math":
      return text(element.latex);
    case "chat":
      return element.messages.forEach((message) => text(message.text));
    case "card-grid":
      return element.cards.forEach((card) => (text(card.title), text(card.body)));
    case "token-probs":
      element.tokens.forEach(text);
      return element.next.forEach((next) => (text(next.token), said.numbers.push(next.p)));
    case "citation":
      return element.keys.forEach(text);
    case "image":
    case "video":
      return file(element.src);
    case "audio":
      text(element.label);
      return file(element.src);
    case "embed":
      text(element.title);
      return file(element.url);
    case "qr":
      text(element.caption);
      return file(element.data);
    case "timer":
      return text(element.label);
    case "raw":
      return file(element.original ?? element.preview);
    default:
      return;
  }
}

function saidOn(slide: Slide): Said {
  const said: Said = { texts: [], numbers: [], files: [] };
  slide.elements.forEach((element) => saidIn(element, said));
  said.texts.push(slide.notes ?? "", slide.footer?.footer ?? "");
  return said;
}

/** A number, with its separators, or a word: letters and digits with the apostrophes between them. */
const TOKEN = /(?<![\p{L}\p{M}\p{N}])[-−]?\d+(?:[.,]\d+)*(?![\p{L}\p{M}\p{N}])|[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu;
const NUMBER = /^[-−]?\d+(?:[.,]\d+)*$/;
/** Signs that change what a number means. */
const SIGNS = /[%‰€$£¥°<>≤≥±≈]/g;

const numberKey = (value: number): string => `#${Number(value.toPrecision(12))}`;

/** What two ways of writing the same word or number share: `1,200` and 1200, `it’s` and `it's`. */
function keyOf(token: string): string {
  if (!NUMBER.test(token)) return token.replaceAll("’", "'");
  const plain = token.replace("−", "-");
  const grouped = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain) ? plain.replaceAll(",", "") : plain.replace(",", ".");
  const value = Number(grouped);
  return Number.isNaN(value) ? plain : numberKey(value);
}

/** Every word and number, by its key, as often as it is said: how it was written each time. */
function tokensOf(said: Said): Map<string, string[]> {
  const found = new Map<string, string[]>();
  const add = (key: string, written: string): void => void (found.get(key)?.push(written) ?? found.set(key, [written]));
  for (const text of said.texts) for (const [token] of text.matchAll(TOKEN)) add(keyOf(token), token);
  for (const value of said.numbers) add(numberKey(value), String(Number(value.toPrecision(12))));
  return found;
}

/** The counts a slide of steps draws beside them (1, 2, 3, each a text of its own): part of the design, not something said. */
function countsOn(said: Said): Set<string> {
  const alone = said.texts.map((text) => text.trim()).filter((text) => /^\d{1,2}$/.test(text));
  const sorted = alone.map(Number).sort((a, b) => a - b);
  return sorted.length > 1 && sorted.every((n, i) => n === i + 1) ? new Set(sorted.map(numberKey)) : new Set();
}

/** What `a` has more of than `b`, less one of each of the `counts` that only the design writes. */
function more(a: Map<string, string[]>, b: Map<string, string[]>, counts: ReadonlySet<string>): string[] {
  return [...a].flatMap(([key, written]) => {
    const extra = written.length - (b.get(key)?.length ?? 0);
    return extra > 0 ? written.slice(written.length - extra + (counts.has(key) ? 1 : 0)) : [];
  });
}

const signsOf = (said: Said): Set<string> => new Set(said.texts.flatMap((text) => text.match(SIGNS) ?? []));

/** What a slide says now that it did not, and what it does not say any more. A slide that is not there says nothing. */
export function wordChange(before: Slide | null, after: Slide | null): WordChange {
  const nothing: Said = { texts: [], numbers: [], files: [] };
  const [was, now] = [before ? saidOn(before) : nothing, after ? saidOn(after) : nothing];
  const [old, fresh] = [tokensOf(was), tokensOf(now)];
  const [oldSigns, newSigns] = [signsOf(was), signsOf(now)];
  return {
    gone: [...more(old, fresh, countsOn(was)), ...[...oldSigns].filter((sign) => !newSigns.has(sign))],
    added: [...more(fresh, old, countsOn(now)), ...[...newSigns].filter((sign) => !oldSigns.has(sign))],
    pictures: [...new Set(was.files)].filter((file) => !now.files.includes(file)),
  };
}

/** Whether nothing said was lost, added or changed. */
export const saysTheSame = (change: WordChange): boolean => change.gone.length + change.added.length + change.pictures.length === 0;

/** How many words a line names before it only counts the rest. */
const NAMED = 6;

const listed = (words: readonly string[]): string => {
  const named = words.slice(0, NAMED).map((word) => `“${word}”`).join(", ");
  return words.length > NAMED ? `${named} and ${words.length - NAMED} more` : named;
};

/** The change in a line: "Words changed: “12” is gone, “13” is new." */
export function changeWords({ gone, added, pictures }: WordChange): string {
  const parts = [...(gone.length > 0 ? [`${listed(gone)} ${gone.length === 1 ? "is" : "are"} gone`] : []), ...(added.length > 0 ? [`${listed(added)} ${added.length === 1 ? "is" : "are"} new`] : [])];
  const words = parts.length > 0 ? `Words changed: ${parts.join(", ")}.` : "";
  const left = pictures.length === 0 ? "" : pictures.length === 1 ? "A picture or film was left out." : `${pictures.length} pictures or films were left out.`;
  return [words, left].filter(Boolean).join(" ") || "Every word and number is as it was.";
}
