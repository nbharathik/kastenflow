// A text pasted into the title. A page just made has its cursor there, so an
// article copied elsewhere lands in the title first: as one line it would lose
// its paragraphs, and a title of a million letters is drawn in every list. The
// first line stays as the title and the rest goes into the page.

/** What was copied: plain, and formatted when it came so. */
export interface Clip {
  text: string;
  html: string;
}

/** A line longer than this is a paragraph, not a title. */
const LONGEST = 300;
/** A first line that begins a list, a table, a quote, code, a formula or HTML is part of the text. */
const NO_TITLE = /^(?:[-*+>|<]|\d+[.)]\s|`{3}|~{3}|\$\$)/;

/** What a paste into the title gives: the title (null to leave it as it is) and what goes into the page. Null for a
 * title, or part of one, which is pasted as usual. `whole` says that the paste is all there will be in the title. */
export function titleAndText(clip: Clip, whole: boolean): { title: string | null; rest: Clip } | null {
  const text = clip.text.trim();
  if (text.length <= LONGEST && !/\n\s*\n/.test(text)) return null;
  const end = text.indexOf("\n");
  const line = (end < 0 ? text : text.slice(0, end)).trim();
  const all = { title: null, rest: clip };
  if (!whole || end < 0 || line.length > LONGEST || NO_TITLE.test(line)) return all;
  const rest = text.slice(end).replace(/^(?:[ \t\r]*\n)+/, "");
  if (!clip.html) return { title: line.replace(/^#{1,6}\s+/, ""), rest: { text: rest, html: "" } };
  const html = withoutFirst(clip.html, line);
  return html === null ? all : { title: line, rest: { text: rest, html } };
}

const wordsOf = (node: Node) => (node.textContent ?? "").replace(/\s+/g, " ").trim();
/** Looked into this many boxes in boxes for the first line. */
const DEEPEST = 12;

/** Formatted text without its first line, when that is a piece of its own that reads `line`. */
function withoutFirst(html: string, line: string): string | null {
  const { body } = new DOMParser().parseFromString(html, "text/html");
  const wanted = line.replace(/\s+/g, " ");
  let inside: Node = body;
  for (let deep = 0; deep < DEEPEST; deep++) {
    const first = [...inside.childNodes].find((node) => !(node instanceof HTMLStyleElement) && node.nodeType !== Node.COMMENT_NODE && wordsOf(node) !== "");
    if (!first) return null;
    if (wordsOf(first) === wanted) {
      (first as ChildNode).remove();
      return body.innerHTML;
    }
    inside = first;
  }
  return null;
}
