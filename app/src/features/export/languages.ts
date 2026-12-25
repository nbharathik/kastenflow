// The languages offered where a page, a deck or the vault names its own: the common ones by their own names, with the English name
// beside it. Any other tag a file already has is kept and shown. Loaded when a picker opens.

import { COMMON_LANGUAGES } from "@kasten-slides/react/languages";

import { isLanguage, languageName } from "./language";

export interface LanguageChoice {
  tag: string;
  /** "Dansk". */
  own: string;
  /** "Danish". */
  english: string;
}

let made: LanguageChoice[] | null = null;

const choice = (tag: string): LanguageChoice => {
  const own = languageName(tag, tag);
  return { tag, own: own.charAt(0).toLocaleUpperCase(tag) + own.slice(1), english: languageName(tag) };
};

/** The languages by their English names; `current` is among them whatever it is. */
export function languages(current?: string | null): LanguageChoice[] {
  made ??= COMMON_LANGUAGES.map(choice).sort((a, b) => a.english.localeCompare(b.english, "en"));
  const known = !current || made.some((one) => one.tag.toLowerCase() === current.toLowerCase());
  return known ? made : [choice(current), ...made];
}

const plain = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** The languages whose own name, English name or tag has a word that starts with what is typed. A tag typed whole that is not in the list is offered too. */
export function findLanguages(query: string, current?: string | null): LanguageChoice[] {
  const asked = plain(query.trim());
  const all = languages(current);
  if (!asked) return all;
  const found = all.filter((one) => plain(one.tag).startsWith(asked) || [one.own, one.english].some((name) => plain(name).split(/[\s(]+/).some((word) => word.startsWith(asked)) || plain(name).startsWith(asked)));
  const typed = query.trim();
  // "and" is a tag by its form: only one that has a name is a language.
  return found.length === 0 && isLanguage(typed) && languageName(typed) !== typed ? [choice(typed)] : found;
}
