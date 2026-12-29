// The languages a page or a deck can be said to be in, each by its own name,
// so that it is found by whoever reads it. The code goes into the file
// (`language: da`), and from there wherever a voice or a spelling check has to
// know it: the text on screen, exports and published pages.

export interface TextLanguage {
  code: string;
  /** In the language itself. */
  name: string;
  /** In English, to be found by. */
  english: string;
}

export const TEXT_LANGUAGES: readonly TextLanguage[] = (
  [
    ["en", "English", "English"],
    ["en-GB", "English (UK)", "British English"],
    ["en-US", "English (US)", "American English"],
    ["ar", "العربية", "Arabic"],
    ["bn", "বাংলা", "Bengali"],
    ["bg", "Български", "Bulgarian"],
    ["ca", "Català", "Catalan"],
    ["cs", "Čeština", "Czech"],
    ["da", "Dansk", "Danish"],
    ["de", "Deutsch", "German"],
    ["et", "Eesti", "Estonian"],
    ["el", "Ελληνικά", "Greek"],
    ["es", "Español", "Spanish"],
    ["fa", "فارسی", "Persian"],
    ["fr", "Français", "French"],
    ["ga", "Gaeilge", "Irish"],
    ["he", "עברית", "Hebrew"],
    ["hi", "हिन्दी", "Hindi"],
    ["hr", "Hrvatski", "Croatian"],
    ["id", "Bahasa Indonesia", "Indonesian"],
    ["is", "Íslenska", "Icelandic"],
    ["it", "Italiano", "Italian"],
    ["ja", "日本語", "Japanese"],
    ["ko", "한국어", "Korean"],
    ["la", "Latina", "Latin"],
    ["lv", "Latviešu", "Latvian"],
    ["lt", "Lietuvių", "Lithuanian"],
    ["hu", "Magyar", "Hungarian"],
    ["nl", "Nederlands", "Dutch"],
    ["nb", "Norsk", "Norwegian"],
    ["pl", "Polski", "Polish"],
    ["pt", "Português", "Portuguese"],
    ["pt-BR", "Português (Brasil)", "Brazilian Portuguese"],
    ["ro", "Română", "Romanian"],
    ["ru", "Русский", "Russian"],
    ["sk", "Slovenčina", "Slovak"],
    ["sl", "Slovenščina", "Slovenian"],
    ["sr", "Српски", "Serbian"],
    ["fi", "Suomi", "Finnish"],
    ["sv", "Svenska", "Swedish"],
    ["ta", "தமிழ்", "Tamil"],
    ["th", "ไทย", "Thai"],
    ["tr", "Türkçe", "Turkish"],
    ["uk", "Українська", "Ukrainian"],
    ["ur", "اردو", "Urdu"],
    ["vi", "Tiếng Việt", "Vietnamese"],
    ["zh-Hans", "简体中文", "Chinese (simplified)"],
    ["zh-Hant", "繁體中文", "Chinese (traditional)"],
  ] as const
).map(([code, name, english]) => ({ code, name, english }));

/** The languages offered; one written by hand that is not in the list is offered too, by its code. */
export function languagesWith(now: string | null | undefined): readonly TextLanguage[] {
  return !now || TEXT_LANGUAGES.some((l) => l.code === now) ? TEXT_LANGUAGES : [{ code: now, name: now, english: now }, ...TEXT_LANGUAGES];
}
