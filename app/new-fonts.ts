// The style sheets of the bundled fonts name each face in several formats: `.woff2`, which every window and browser
// KastenFlow runs in loads, and older ones that nothing ever asks for. Each file a style sheet names goes into the
// installers, and fonts cannot be packed any smaller, so the old names go before the build looks for their files.
// The PDF export and the animations read `.woff` and `.ttf` files; they import theirs by name and keep them.

interface Declaration {
  prop: string;
  value: string;
  parent?: { type: string; name?: string };
}

/** The sources of one `src`, without the old formats where it has a `.woff2`. */
export function newestOnly(src: string): string {
  // The commas between sources, not the ones inside `url(data:…)`.
  const sources = src.split(/,(?![^(]*\))/).map((source) => source.trim());
  const format = (source: string) => /format\(\s*["']?([\w-]+)/.exec(source)?.[1];
  if (!sources.some((source) => format(source) === "woff2")) return src;
  return sources.filter((source) => (format(source) ?? "woff2") === "woff2").join(", ");
}

/** The same as a PostCSS plugin, for the fonts' own rules. */
export const newFonts = {
  postcssPlugin: "new-fonts",
  Declaration(rule: Declaration): void {
    if (rule.prop !== "src" || rule.parent?.name !== "font-face") return;
    const value = newestOnly(rule.value);
    // Only a real change is written: PostCSS visits a rule again after each one.
    if (value !== rule.value) rule.value = value;
  },
};
