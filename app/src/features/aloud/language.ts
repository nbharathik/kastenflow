// Which language a text is in, as far as the voice needs to know. A page does
// not say, so it is told by its letters and its commonest words, and is the
// computer's own language when they do not tell.

import { baseOf } from "./local-voices";

const LETTERS: [RegExp, string][] = [
  [/[\u3040-\u30ff]/g, "ja"],
  [/[\uac00-\ud7af]/g, "ko"],
  [/[\u4e00-\u9fff]/g, "zh"],
  [/[\u0590-\u05ff]/g, "he"],
  [/[\u0600-\u06ff]/g, "ar"],
  [/[\u0900-\u097f]/g, "hi"],
  [/[\u0b80-\u0bff]/g, "ta"],
  [/[\u0e00-\u0e7f]/g, "th"],
  [/[\u0370-\u03ff]/g, "el"],
  [/[іїєґ]/gi, "uk"],
  [/[\u0400-\u04ff]/g, "ru"],
];

const WORDS: Record<string, string> = {
  en: "the and of to is that it with for are was this not have from",
  de: "der die und das ist nicht ein eine mit zu den auf für von sich auch",
  fr: "le les et des est une que dans pour pas qui sur avec ce sont",
  es: "el los y que en una es por con para las se no como más",
  it: "il che di è una per non sono con gli della nel anche più",
  pt: "o os que e do da em um uma não para com mais como são",
  nl: "de het een en van ik dat niet zijn op te met voor ook",
  sv: "och att det som en är på för av inte med till har den",
  pl: "i w nie na się że do jest to z jak co ale przez",
};
const COMMON = Object.entries(WORDS).map(([lang, words]) => [lang, new Set(words.split(" "))] as const);

/** How much of a text is looked at. */
const ENOUGH = 4000;

/** The language of `text`; `usual` when it does not tell, or tells that language too (`en-GB` stays so). */
export function languageOf(text: string, usual: string): string {
  const part = text.slice(0, ENOUGH);
  const letters = part.match(/\p{L}/gu)?.length ?? 0;
  if (letters === 0) return usual;
  const settle = (lang: string) => (baseOf(usual) === lang ? usual : lang);
  for (const [script, lang] of LETTERS) if ((part.match(script)?.length ?? 0) > letters * (lang === "uk" ? 0.03 : 0.2)) return settle(lang);
  const words = part.toLowerCase().match(/\p{L}+/gu) ?? [];
  const scores = COMMON.map(([lang, common]) => ({ lang, hits: words.filter((w) => common.has(w)).length })).sort((a, b) => b.hits - a.hits);
  const [best, second] = scores;
  // A few shared words ("en", "die") are no proof.
  if (!best || !second || best.hits < 3 || best.hits < second.hits * 1.3) return usual;
  return settle(best.lang);
}
