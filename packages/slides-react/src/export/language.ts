// Which language a text is in, for a file that has to say so (a screen reader reads a PDF with the voice of its language). Found by the
// small words that every text of a language is full of; a text that has too few of them, or as many of another, is of no known language.

const COMMON: Record<string, string> = {
  en: "the and of to in is that for with are this on we you it as be from not",
  de: "der die das und ist nicht ein eine mit von zu auf für sind den dem wir ich auch wird",
  fr: "le la les et est une des dans pour que pas avec sur nous vous sont du ce qui au",
  es: "el los las y es una para con que por del se no más como son su al está lo",
  it: "il di che è una per con non sono della del gli nel alla più come le si da i",
  pt: "o os e é uma para com que não do da em por mais como são ao dos das se",
  nl: "de het een en is van niet met op voor dat zijn wij ook aan te bij naar wordt die",
};

const SETS = Object.entries(COMMON).map(([code, words]) => [code, new Set(words.split(" "))] as const);

/** The language's code (`en`, `de`), or null when the text does not say it clearly. */
export function languageOf(text: string): string | null {
  const words = text.toLowerCase().match(/\p{L}+/gu) ?? [];
  const [first, second] = SETS.map(([code, common]) => ({ code, hits: words.filter((word) => common.has(word)).length })).sort((a, b) => b.hits - a.hits);
  if (!first || first.hits < 3 || first.hits < words.length * 0.08) return null;
  return second && second.hits * 1.3 > first.hits ? null : first.code;
}
