// What to write at the caret for a chosen reference: `\cite{key}`, or, when
// the caret is already inside the braces of a citation command, just the key
// (with the commas a list needs), so a second pick extends the citation.

const IN_CITE = /\\[A-Za-z]*cite[A-Za-z]*\*?(?:\[[^\]]*\]){0,2}\{([^{}]*)$/;

const LOADS = /^[^%\n]*(?:\\bibliography\{|\\addbibresource|\\printbibliography|\\begin\{thebibliography\})/m;
const PARTS = /^[^%\n]*\\(?:input|include|subfile)\s*\{/m;

/** The text loads its own bibliography, so what it cites is shown. */
export const loadsBibliography = (text: string): boolean => LOADS.test(text);

/** The lines that show the list of references, and where they go, for a main file that has none. Null when it has one, or when one of the files it takes in may have it. */
export function referenceList(text: string): { at: number; insert: string } | null {
  if (loadsBibliography(text) || PARTS.test(text)) return null;
  const at = text.lastIndexOf("\n\\end{document}") + 1;
  if (at === 0) return null;
  if (/^[^%\n]*\\documentclass(?:\[[^\]]*\])?\{beamer\}/m.test(text)) {
    return { at, insert: "\n\\begin{frame}[allowframebreaks]{References}\n  \\bibliographystyle{plain}\n  \\bibliography{references}\n\\end{frame}\n" };
  }
  return { at, insert: "\n\\bibliographystyle{plain}\n\\bibliography{references}\n" };
}

/** `before` and `after` are the text of the caret's line on each side of it. */
export function citationText(before: string, after: string, key: string): string {
  const open = IN_CITE.exec(before);
  const closes = /^[^{}]*\}/.test(after);
  if (!open || !closes) return `\\cite{${key}}`;
  const arg = open[1] ?? "";
  const rest = /^[^{}]*/.exec(after)?.[0] ?? "";
  const commaBefore = arg.trim() !== "" && !arg.trimEnd().endsWith(",");
  const commaAfter = rest.trim() !== "" && !rest.trimStart().startsWith(",");
  return `${commaBefore ? "," : ""}${key}${commaAfter ? "," : ""}`;
}
