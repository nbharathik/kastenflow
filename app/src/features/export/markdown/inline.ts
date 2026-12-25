// The text of a block as Markdown: marks, links and formulas, with a backslash only where a sign would otherwise mean something.

import { plainText, webAddress, type Inline, type Picture, type Target } from "@kastenflow/web-viewer/render";

export interface Around {
  /** The address of another page of the export, or of a heading on this one; null for what is not in it. */
  link(target: Target): string | null;
  /** The address of a picture; null when it has none, and its words stand there. */
  picture(picture: Picture): string | null;
  /** In a table every row is one line. */
  cell?: boolean;
}

/** Signs an address in brackets cannot hold as they are. Letters of every script stay readable. */
export const addressOf = (path: string): string => path.replace(/[\s%#?()<>\\"]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`);

const PUNCTUATION = /[\p{P}\p{S}]/u;
const isSpace = (c: string) => c === "" || /\s/.test(c);
const isWord = (c: string) => !isSpace(c) && !PUNCTUATION.test(c);
const first = (text: string) => [...text.slice(0, 2)][0] ?? "";
const last = (text: string) => [...text.slice(-2)].at(-1) ?? "";

/** Whether a mark between `before` and `inner` opens there; the same question backwards says whether it closes. */
const opens = (before: string, inner: string): boolean => !isSpace(inner) && (!PUNCTUATION.test(inner) || isSpace(before) || PUNCTUATION.test(before));

/** What is only words by now, joined, so that signs are judged by what really stands beside them. */
function simplified(nodes: readonly Inline[], around: Around): Inline[] {
  const out: Inline[] = [];
  const add = (node: Inline): void => {
    const before = out.at(-1);
    if (node.type === "text" && before?.type === "text") out[out.length - 1] = { type: "text", text: before.text + node.text };
    // Two bold runs side by side are one: `**a****b**` is not read as two.
    else if ((node.type === "strong" || node.type === "em" || node.type === "del" || node.type === "u") && before?.type === node.type) out[out.length - 1] = { type: node.type, children: [...before.children, ...node.children] };
    else if (node.type !== "text" || node.text) out.push(node);
  };
  for (const node of nodes) {
    if (node.type === "color") simplified(node.children, around).forEach(add);
    else if (node.type === "cite") add({ type: "text", text: node.label });
    else if (node.type === "mention" && around.link(node.target) === null) add({ type: "text", text: node.label });
    else if (node.type === "link" && node.target.to !== "web" && around.link(node.target) === null) simplified(node.children, around).forEach(add);
    else if (node.type === "picture" && around.picture(node.picture) === null) add({ type: "text", text: node.alt || node.title || "" });
    else if (node.type === "raw" && /^\s*<!--/.test(node.text)) continue;
    else add(node);
  }
  return out;
}

interface Signs {
  /** Whether a dollar has to be told from a formula's. */
  dollars: boolean;
  tildes: boolean;
  /** Inside a link's words brackets would end it. */
  linked: boolean;
}

const count = (text: string, sign: string) => text.split(sign).length - 1;

function signsOf(nodes: readonly Inline[]): Signs {
  const has = (type: Inline["type"], list: readonly Inline[]): boolean => list.some((n) => n.type === type || ("children" in n && has(type, n.children)));
  const text = plainText(nodes);
  // `$5 and $10` are two prices for every reader: digits after each, and nothing but plain words between them.
  const parts = text.split("$");
  const prices = parts.length <= 2 || (parts.slice(1).every((p) => /^\d/.test(p)) && parts.slice(1, -1).every((p) => /^[\w\s.,%'-]*$/.test(p)) && nodes.filter((n) => plainText([n]).includes("$")).length === 1);
  return { dollars: has("math", nodes) || !prices, tildes: has("del", nodes) || count(text, "~") > 1, linked: false };
}

/** `text` with a backslash before each sign that would be read as markup. `next` is what follows it. */
function escaped(text: string, signs: Signs, next: Inline | undefined): string {
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    const before = i > 0 ? text[i - 1]! : "";
    const after = text[i + 1] ?? "";
    const edge = (i === 0 && out === "") || (after === "" && next !== undefined);
    let marks = false;
    if (c === "\\") marks = after === "" ? next !== undefined : /[!-/:-@[-`{-~\n]/.test(after);
    else if (c === "`") marks = true;
    else if (c === "*") marks = edge || !(isSpace(before) && isSpace(after));
    else if (c === "_") marks = edge || !((isSpace(before) && isSpace(after)) || (isWord(before) && isWord(after)));
    else if (c === "~") marks = signs.tildes;
    else if (c === "$") marks = signs.dollars || after === "$";
    else if (c === "<") marks = /[a-z/!?]/i.test(after);
    else if (c === "&") marks = /^&(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);/i.test(text.slice(i, i + 40));
    else if (c === "[") marks = signs.linked || /[[^@]/.test(after);
    else if (c === "]") marks = signs.linked || after === "(";
    else if (c === "!") marks = after === "" && (next?.type === "link" || next?.type === "mention" || next?.type === "footnote");
    out += marks ? `\\${c}` : c;
  }
  return out;
}

function code(text: string, cell: boolean): string {
  const plain = text.replace(/\n/g, " ");
  const longest = Math.max(0, ...(plain.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  const pad = /^`|`$/.test(plain) || (/^ .* $/.test(plain) && plain.trim() !== "") ? " " : "";
  const inner = `${fence}${pad}${plain}${pad}${fence}`;
  return cell ? inner.replace(/\|/g, "\\|") : inner;
}

function formula(tex: string, cell: boolean, after: string): string {
  // A bar would end the cell, with a backslash as without.
  const one = tex.replace(/\s*\n\s*/g, " ").trim();
  const inner = cell ? one.replace(/\\\|/g, "\\Vert ").replace(/\|/g, "\\vert ").trim() : one;
  return /^\d/.test(after) ? `$$${inner}$$` : `$${inner}$`;
}

const titled = (title: string | undefined): string => (title ? ` "${title.replace(/\s+/g, " ").replace(/[\\"]/g, "\\$&")}"` : "");

const pictureText = (address: string, alt: string, title: string | undefined): string => `![${alt.replace(/\s+/g, " ").replace(/[\\[\]`*_<$]/g, "\\$&")}](${address}${titled(title)})`;

/** A web address as it goes into brackets. */
const webText = (href: string): string => (/[\s<>]/.test(href) ? addressOf(href) : /[()]/.test(href) ? `<${href}>` : href);

/** `nodes` as Markdown. `after` is the sign that follows them. */
function runs(nodes: readonly Inline[], around: Around, signs: Signs, before = "", after = ""): string {
  const cell = around.cell ?? false;
  const list = simplified(nodes, around);
  let out = "";
  const prev = () => last(out) || before;

  list.forEach((node, i) => {
    const next = list[i + 1];
    // What follows is written later, so its first sign is found by writing it now.
    const following = () => (next ? first(one(next, list[i + 2], " ", "")) : after);
    out += one(node, next, prev(), following);
  });
  return out;

  function one(node: Inline, next: Inline | undefined, prior: string, following: string | (() => string)): string {
    const follows = () => (typeof following === "string" ? following : following());
    switch (node.type) {
      case "text":
        return cell ? escaped(node.text.replace(/\s*\n\s*/g, " "), signs, next).replace(/\|/g, "\\|") : escaped(node.text, signs, next);
      case "strong":
        return mark(node.children, () => "**", "strong", prior, follows);
      case "em":
        // Beside a bold mark an underline keeps the two apart.
        return mark(node.children, (inner) => (prior === "*" || inner.startsWith("*") || inner.endsWith("*") || next?.type === "strong" ? (isWord(prior) || isWord(follows()) ? "" : "_") : "*"), "em", prior, follows);
      case "del":
        return mark(node.children, () => "~~", "del", prior, follows);
      case "u": {
        const inner = runs(node.children, around, signs, ">", "<");
        return inner && `<u>${inner}</u>`;
      }
      case "code":
        return code(node.text, cell);
      case "math":
        return formula(node.tex, cell, follows());
      case "break":
        return next === undefined ? "" : cell ? "<br>" : "  \n";
      case "link": {
        const address = node.target.to === "web" ? webText(node.target.href) : around.link(node.target)!;
        const words = plainText(node.children);
        if (node.target.to === "web" && !node.title && !/[\s<>|]/.test(words) && (/^https?:/i.test(words) ? webAddress(words) : `mailto:${words}`) === node.target.href) return `<${words}>`;
        return `[${runs(node.children, around, { ...signs, linked: true }, "[", "]") || address}](${address}${titled(node.title)})`;
      }
      case "mention":
        return `[${one({ type: "text", text: node.label }, undefined, "[", "]").replace(/(?<!\\)[[\]]/g, "\\$&")}](${around.link(node.target)!})`;
      case "picture":
        return cell ? pictureText(around.picture(node.picture)!, node.alt, node.title).replace(/\|/g, "\\|") : pictureText(around.picture(node.picture)!, node.alt, node.title);
      case "footnote":
        return `[^${footnoteName(node)}]`;
      case "raw":
        return node.text;
      // Turned into words before.
      case "cite":
      case "color":
        return "";
    }
  }

  /** Marks stand right at the words, so spaces inside move out. Where Markdown would not read them as marks, the HTML element says the same. */
  function mark(children: readonly Inline[], signOf: (inner: string) => string, tag: string, prior: string, follows: () => string): string {
    const inner = runs(children, around, signs, "*", "*");
    const [, lead = "", words = "", trail = ""] = /^(\s*)([^]*?)(\s*)$/.exec(inner) ?? [];
    if (!words) return inner;
    const sign = signOf(words);
    const after = trail ? " " : follows();
    if (sign && opens(lead ? " " : prior, first(words)) && opens(after, last(words))) return `${lead}${sign}${words}${sign}${trail}`;
    return `${lead}<${tag}>${words}</${tag}>${trail}`;
  }
}

/** What a footnote is called: its own name when it is a plain word, else its number. */
export const footnoteName = ({ id, n }: { id: string; n: number }): string => (/^[\w-]+$/.test(id) ? id : String(n));

/** A line that would be read as something else than a line of its paragraph. */
function lineStart(line: string): string {
  const text = line.replace(/^[ \t]+/, "");
  if (/^(?:#{1,6}(?:[ \t]|$)|>|[-+*](?:[ \t]|$)|=+[ \t]*$|~~~|\[!|\[[ xX]\](?:[ \t]|$))/.test(text) || /^(?:-[ \t]*)+$|^(?:_[ \t]*){3,}$|^[|:][|:\- \t]*$/.test(text)) return `\\${text}`;
  return text.replace(/^(\d{1,9})([.)])(?=[ \t]|$)/, "$1\\$2").replace(/^(\[[^\]]*\]):/, "$1\\:");
}

/** The words of a paragraph, over as many lines as they had. */
export function paragraphText(nodes: readonly Inline[], around: Around): string {
  return runs(nodes, around, signsOf(nodes))
    .replace(/^\s+|\s+$/g, "")
    .replace(/[ \t]+ {2}\n/g, "  \n")
    .split("\n")
    .map(lineStart)
    .join("\n");
}

/** The words of a heading or a title, which are one line. */
export const lineText = (nodes: readonly Inline[], around: Around): string => runs(nodes, around, signsOf(nodes)).replace(/\s*\n\s*/g, " ").trim();

/** The words of a table's cell. */
export const cellText = (nodes: readonly Inline[], around: Around): string => runs(nodes, { ...around, cell: true }, signsOf(nodes)).replace(/\s*\n\s*/g, " ").trim();

/** A picture on a line of its own. */
export const figureText = (address: string, alt: string, caption: string): string => pictureText(address, alt, caption || undefined);

const ENTITY = (c: string) => `&#${c.charCodeAt(0)};`;

/** A toggle's title. It stands inside HTML, where most readers know no Markdown, so its marks are HTML and its signs entities, which every reader knows. */
export function summaryHtml(nodes: readonly Inline[], around: Around): string {
  const words = (text: string) => text.replace(/\s+/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/[\\`*_[\]$~]/g, ENTITY);
  const one = (node: Inline): string => {
    switch (node.type) {
      case "text":
        return words(node.text);
      case "strong":
      case "em":
      case "del":
      case "u":
        return `<${node.type}>${node.children.map(one).join("")}</${node.type}>`;
      case "code":
        return `<code>${words(node.text)}</code>`;
      case "link":
        return node.target.to === "web" ? `<a href="${node.target.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${node.children.map(one).join("")}</a>` : node.children.map(one).join("");
      case "color":
        return node.children.map(one).join("");
      case "math":
        return `$${node.tex.replace(/\s+/g, " ").replace(/</g, "\\lt ").trim()}$`;
      case "raw":
        return "";
      case "break":
        return " ";
      default:
        return words(plainText([node]));
    }
  };
  return simplified(nodes, around).map(one).join("").trim();
}
