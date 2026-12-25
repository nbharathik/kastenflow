// The language a page or a deck is written in: `language: da` in a page's head. It is written only when a person picks one, never by
// guessing, and goes along into every export, so the right voice reads it.

/** A language tag as the web writes them: `da`, `pt-BR`, `zh-Hant`. */
const TAG = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i;

export const isLanguage = (tag: string): boolean => TAG.test(tag.trim());

/** The language named in a page's head (`prefix` is its frontmatter with its fences); null when none is, or it is no language. */
export function languageOf(prefix: string): string | null {
  const found = /^language:[ \t]*(["']?)([^"'#\r\n]*)\1[ \t]*(?:#.*)?$/im.exec(prefix)?.[2]?.trim() ?? "";
  return found && isLanguage(found) ? found : null;
}

/** What a language is called: in English, or in the language `named`. The tag itself when it has no name. */
export function languageName(tag: string, named = "en"): string {
  try {
    return new Intl.DisplayNames([named, "en"], { type: "language" }).of(tag) ?? tag;
  } catch {
    return tag;
  }
}
