// What the slides of a deck say: title, words and notes, to be read on a phone
// without drawing the slides.

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isObject) : []);

export interface SlideWords {
  /** "" for a slide without one. */
  title: string;
  /** Its other words, a line for each paragraph. */
  words: string[];
  /** What the speaker wrote down for it. */
  notes: string;
  /** Left out when the deck is shown. */
  hidden: boolean;
}

/** How deep groups and tables are looked into, and how much of one slide is shown. */
const DEEPEST = 12;
const MOST_LINES = 200;

/** Every slide in order; null when the text is no deck. */
export function slideWords(text: string): SlideWords[] | null {
  let deck: unknown;
  try {
    deck = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(deck) || !Array.isArray(deck.slides)) return null;
  return list(deck.slides).map((slide) => {
    const elements = list(slide.elements);
    const texts = elements.filter((element) => element.type === "text" || element.text !== undefined);
    const heading = texts.find((element) => element.placeholder === "title") ?? texts[0];
    const words: string[] = [];
    for (const element of elements) if (element !== heading) wordsIn(element, 0, words);
    return {
      title: heading ? linesOf(heading).join(" ").slice(0, 200) : "",
      words: words.slice(0, MOST_LINES),
      notes: typeof slide.notes === "string" ? slide.notes.trim() : "",
      hidden: slide.hidden === true,
    };
  });
}

const linesOf = (element: Record<string, unknown>): string[] => {
  const lines: string[] = [];
  wordsIn(element, 0, lines);
  return lines;
};

/** The words of anything that holds paragraphs: a text, a shape, a table's cells, a group's members. */
function wordsIn(value: unknown, depth: number, out: string[]): void {
  if (depth > DEEPEST) return;
  if (Array.isArray(value)) return value.forEach((one) => wordsIn(one, depth + 1, out));
  if (!isObject(value)) return;
  for (const [key, held] of Object.entries(value)) {
    if (key === "paragraphs") {
      for (const paragraph of list(held)) {
        const line = list(paragraph.runs)
          .map((run) => (typeof run.t === "string" ? run.t : ""))
          .join("")
          .replace(/\s+/g, " ")
          .trim();
        if (line) out.push(line);
      }
    } else wordsIn(held, depth + 1, out);
  }
}
