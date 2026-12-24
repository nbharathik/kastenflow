// The titles of a deck's slides, for a phone that shows its outline and
// leaves the slides themselves to the computer.

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const list = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? value.filter(isObject) : []);

/** Every slide's title in order, "" for a slide without one; null when the text is no deck. */
export function slideTitles(text: string): string[] | null {
  let deck: unknown;
  try {
    deck = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(deck) || !Array.isArray(deck.slides)) return null;
  return list(deck.slides).map((slide) => {
    const texts = list(slide.elements).filter((element) => element.type === "text" || element.text !== undefined);
    const title = texts.find((element) => element.placeholder === "title") ?? texts[0];
    return title ? wordsIn(title) : "";
  });
}

function wordsIn(element: Record<string, unknown>): string {
  const text = isObject(element.text) ? element.text : {};
  return list(text.paragraphs)
    .map((paragraph) => list(paragraph.runs).map((run) => (typeof run.t === "string" ? run.t : "")).join(""))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
}
