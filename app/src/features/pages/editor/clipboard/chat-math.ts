// Formulas as chats write them in Markdown, `\(a^2\)` in a line and `\[…\]` on
// lines of their own, become the page's `$a^2$` and `$$`. In Markdown those
// backslashes would only escape the brackets, and the formula would be lost.

/** Code, which stays as it is, or a formula: in a line, or alone on its lines. */
const PARTS = /(^ {0,3}(`{3,}|~{3,})[\s\S]*?(?:^ {0,3}\2[`~]*[ \t]*$|$(?![\s\S]))|(`+)(?:[^`]|(?!\3)`)+?\3(?!`))|\\\(([^\n]+?)\\\)|^([ \t]*)\\\[([\s\S]+?)\\\][ \t]*$/gm;

/** Words in escaped square brackets are no formula. */
const SIGN = /[\\^_=+<>\d]/;

export function chatMath(text: string): string {
  if (!/\\[([]/.test(text)) return text;
  return text.replace(PARTS, (all: string, code?: string, _fence?: string, _ticks?: string, line?: string, indent = "", block = "") => {
    if (code !== undefined) return all;
    if (line !== undefined) return line.trim() && !line.includes("$") ? `$${line.trim()}$` : all;
    if (!SIGN.test(block) || /\n[ \t]*\n/.test(block.trim())) return all;
    const inside = block.trim().split("\n").map((row: string) => `${indent}${row.trim()}`);
    return [`${indent}$$`, ...inside, `${indent}$$`].join("\n");
  });
}
