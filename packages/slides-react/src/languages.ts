// The languages offered where a deck, a page or a vault names its own, and what a language tag looks like.

/** The common languages, by their tags. */
export const COMMON_LANGUAGES: readonly string[] =
  "ar bg bn ca cs cy da de el en en-GB en-US eo es es-MX et eu fa fi fo fr fr-CA ga gl he hi hr hu hy id is it ja ka kk kl ko la lt lv mk ms mt nb nl nn pl pt pt-BR ro ru sk sl sq sr sv sw ta te th tr uk ur uz vi zh-Hans zh-Hant".split(" ");

/** Whether a word has the form of a language tag, as the web and PowerPoint write them. */
export const isLanguageTag = (tag: string): boolean => /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(tag);

/** The language a deck names, or undefined when it names none or something that is no language. */
export const deckLanguage = (deck: { lang?: string | null }): string | undefined => (deck.lang && isLanguageTag(deck.lang) ? deck.lang : undefined);

/** "Danish", and "Danish (Dansk)" with the language's own name; the tag itself when it has no name. */
export function languageLabel(tag: string): string {
  const named = (by: string): string => {
    try {
      return new Intl.DisplayNames([by, "en"], { type: "language" }).of(tag) ?? tag;
    } catch {
      return tag;
    }
  };
  const english = named("en");
  const own = named(tag);
  return own === english ? english : `${english} (${own})`;
}
