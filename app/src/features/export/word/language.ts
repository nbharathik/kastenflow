// The language of the words, for Word's spelling and for the voice that reads them aloud.

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;

/** Whether `text` is written from right to left: its first letter says so. */
export const fromRight = (text: string): boolean => RIGHT_TO_LEFT.test(/\p{L}/u.exec(text)?.[0] ?? "");

/** Whether any of it is, and Word has to be told so. */
export const hasRight = (text: string): boolean => RIGHT_TO_LEFT.test(text);

/** The attributes of `<w:lang>`: Word knows a language by its country as well (`da-DK`), and keeps three apart by their script. */
export function wordLanguage(lang: string | null): Record<string, string> | null {
  if (!lang) return null;
  let tag = lang;
  let language = lang.toLowerCase().split("-")[0]!;
  try {
    const locale = new Intl.Locale(lang).maximize();
    language = locale.language;
    if (locale.region) tag = `${language}-${locale.region}`;
  } catch {
    // Not a language the browser knows: it goes along as it was written.
  }
  if (/^(?:zh|ja|ko)$/.test(language)) return { "w:eastAsia": tag };
  return /^(?:ar|he|fa|ur|yi|ps|sd|ug|dv)$/.test(language) ? { "w:val": tag, "w:bidi": tag } : { "w:val": tag };
}

/** A font for Chinese, Japanese and Korean that Word has, by the language: the same character is drawn differently in each. */
export function eastAsianFont(lang: string | null): string {
  const tag = lang?.toLowerCase() ?? "";
  if (tag.startsWith("ja")) return "Yu Gothic";
  if (tag.startsWith("ko")) return "Malgun Gothic";
  return /^zh-(?:hant|tw|hk|mo)/.test(tag) ? "Microsoft JhengHei" : "Microsoft YaHei";
}
