// A small reader of XML, only as much as the file of an animation needs: where an element begins and ends, comments and CDATA
// skipped, and what words it holds. It never builds a page and runs nothing.

/** An element: where its tag opens, where its inside is, and where it ends. */
export interface Span {
  start: number;
  innerFrom: number;
  innerTo: number;
  end: number;
}

const OPEN = /<!--|<!\[CDATA\[|<\?|<!|<\/?([A-Za-z_:][\w:.-]*)/g;

/** The end of a tag that begins at `at`, over quoted values; -1 when it never ends. */
function tagEnd(text: string, at: number): number {
  let quote = "";
  for (let i = at; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      if (c === quote) quote = "";
    } else if (c === '"' || c === "'") quote = c;
    else if (c === ">") return i + 1;
  }
  return -1;
}

export class XmlFault extends Error {}

/**
 * The first element called `name` (of those `fits` says yes to; `depth` is 0 for the outermost), and that the whole text is well nested. Throws in words when it is not: a file that is broken is
 * never written to.
 */
export function findElement(text: string, name: string, fits: (span: Span, depth: number) => boolean = () => true): Span | null {
  const stack: { name: string; start: number; innerFrom: number }[] = [];
  let found: Span | null = null;
  let roots = 0;
  OPEN.lastIndex = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (let m = OPEN.exec(text); m; m = OPEN.exec(text)) {
    const at = m.index;
    const skip = (from: number, close: string, what: string) => {
      const end = text.indexOf(close, from);
      if (end < 0) throw new XmlFault(`${what} is never closed`);
      OPEN.lastIndex = end + close.length;
    };
    if (m[0] === "<!--") skip(at + 4, "-->", "A comment");
    else if (m[0] === "<![CDATA[") skip(at + 9, "]]>", "A CDATA section");
    else if (m[0] === "<?") skip(at + 2, "?>", "A processing instruction");
    else if (m[0] === "<!") throw new XmlFault("A declaration is not allowed");
    else {
      const end = tagEnd(text, at);
      if (end < 0) throw new XmlFault("A tag is never finished");
      OPEN.lastIndex = end;
      if (m[0].startsWith("</")) {
        const open = stack.pop();
        if (!open || open.name !== m[1]) throw new XmlFault(`</${m[1]}> closes nothing that is open`);
        const span = { start: open.start, innerFrom: open.innerFrom, innerTo: at, end };
        if (!found && open.name === name && fits(span, stack.length)) found = span;
      } else if (text[end - 2] === "/") {
        if (stack.length === 0 && roots++ > 0) throw new XmlFault("There is more than one outer element");
        const span = { start: at, innerFrom: end, innerTo: end, end };
        if (!found && m[1] === name && fits(span, stack.length)) found = span;
      } else {
        if (stack.length === 0 && roots++ > 0) throw new XmlFault("There is more than one outer element");
        if (stack.length > 1000) throw new XmlFault("The elements are nested too deeply");
        stack.push({ name: m[1]!, start: at, innerFrom: end });
      }
    }
  }
  if (stack.length) throw new XmlFault(`<${stack.at(-1)!.name}> is never closed`);
  if (roots === 0) throw new XmlFault("There is no element");
  return found;
}

/** Where the value of an attribute of a tag stands, between its quotes; without one, where the attributes end. */
export function findAttribute(text: string, { start, innerFrom }: Span, name: string): { from: number; to: number; known: boolean } {
  const each = /([^\s=>/]+)\s*=\s*("[^"]*"|'[^']*')/g;
  each.lastIndex = start;
  let end = start + /^<[^\s/>]+/.exec(text.slice(start, innerFrom))![0].length;
  for (let m = each.exec(text); m && m.index < innerFrom; m = each.exec(text)) {
    end = m.index + m[0].length;
    if (m[1] === name) return { from: end - m[2]!.length + 1, to: end - 1, known: true };
  }
  return { from: end, to: end, known: false };
}

const NAMED: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
export const unescapeXml = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (all, name: string) => {
    if (name[0] !== "#") return NAMED[name] ?? all;
    const code = name[1] === "x" || name[1] === "X" ? Number.parseInt(name.slice(2), 16) : Number(name.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });
export const escapeXml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The words inside an element: CDATA as it stands, anything else with its escapes turned back. */
export function wordsIn(inner: string): string {
  if (!inner.includes("<![CDATA[")) return unescapeXml(inner);
  let out = "";
  let at = 0;
  while (at < inner.length) {
    const from = inner.indexOf("<![CDATA[", at);
    const plain = from < 0 ? inner.slice(at) : inner.slice(at, from);
    // White space round the sections only lays the file out.
    if (plain.trim()) out += unescapeXml(plain);
    if (from < 0) break;
    const to = inner.indexOf("]]>", from + 9);
    out += inner.slice(from + 9, to);
    at = to + 3;
  }
  return out;
}

/** Words as a CDATA block of lines of their own; the words `]]>` are split over two sections. */
export const cdata = (words: string): string => `<![CDATA[\n${words.replace(/\]\]>/g, "]]]]><![CDATA[>")}\n]]>`;
/** What `cdata` was given. One line break at each end belongs to the file, not to the words. */
export const fromCdata = (inner: string): string => wordsIn(inner).replace(/^\r?\n/, "").replace(/\r?\n$/, "");
