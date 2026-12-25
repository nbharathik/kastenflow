// Links in the text of a page. Words typed after a link are not part of it; an
// address standing alone is written as just that, as people type it, and
// `[words](address)` typed out becomes the link it says.

import { linkSchema } from "@milkdown/kit/preset/commonmark";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import { $inputRule } from "@milkdown/kit/utils";

import { isKastenLink } from "../../../../lib/kasten-links";
import { leadsTo } from "../menus/addresses";
import type { MdNode } from "./mdast";

/** Holds the address of a link the page may not follow, for a copy of it. */
const WRITTEN = "data-address";

/** The editor draws an address of a kind it does not know (`kasten:`, `zotero:`) as none at all. A link to a place in the vault is
 * drawn with its own, or a click would go nowhere; of any other kind the address is only written beside it, so that cutting,
 * dragging or copying the words within a page does not lose it. */
export const linkEndsAtItsEnd = linkSchema.extendSchema((prev) => (ctx) => {
  const base = prev(ctx);
  return {
    ...base,
    inclusive: false,
    parseDOM: [
      {
        tag: "a[href]",
        getAttrs: (dom) => ({ href: dom.getAttribute("href") || (dom.getAttribute(WRITTEN) ?? ""), title: dom.getAttribute("title") }),
      },
    ],
    toDOM: (mark) => {
      const [tag, attrs] = base.toDOM!(mark, true) as unknown as [string, Record<string, unknown>];
      const { href } = mark.attrs as { href: string };
      if (attrs.href || !href) return [tag, attrs];
      return [tag, isKastenLink(href) ? { ...attrs, href } : { ...attrs, [WRITTEN]: href }];
    },
  };
});

export const linkInputRule = $inputRule(
  () =>
    new InputRule(/(?<![!\\])\[((?:[^[\]\\]|\\.)+)\]\(([^\s()<>]+(?:\([^\s()<>]*\)[^\s()<>]*)?)\)$/, (state, match, start, end) => {
      const link = state.schema.marks.link;
      const $start = state.doc.resolve(start);
      const href = match[2]!;
      // `f[i](x)` is code said in words: a link's address looks like one.
      if (!link || !/[/.#:]/.test(href) || !$start.parent.type.allowsMarkType(link)) return null;
      const words = { from: start + 1, to: start + 1 + match[1]!.length };
      // In code that is still being typed.
      if ($start.parent.textBetween(0, $start.parentOffset, "\n", "\uFFFC").split("`").length % 2 === 0) return null;
      if (state.doc.rangeHasMark(start, words.to, state.schema.marks.inlineCode!) || state.doc.rangeHasMark(words.from, words.to, link)) return null;
      // The last `)` is not in the page yet.
      const tr = state.tr.delete(words.to, end).delete(start, words.from);
      return tr.addMark(start, start + match[1]!.length, link.create({ href })).setStoredMarks($start.marks());
    }),
);

/** Addresses GitHub's Markdown reads as a link wherever they stand between spaces. */
const PLAIN = /^https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#](?:[^\s<>()[\]*|\\`&~]|&(?![a-z0-9]+;?$))*)?$/i;
/** The same for a mail address. */
const PLAIN_MAIL = /^[a-z0-9]+(?:[._+-][a-z0-9]+)*@[a-z0-9]+(?:-+[a-z0-9]+)*(?:\.[a-z0-9]+(?:-+[a-z0-9]+)*)+$/i;

interface WriteState {
  stack: string[];
  enter(construct: string): () => void;
  createTracker(info: object): { move(text: string): string; current(): object };
  containerPhrasing(node: MdNode, info: object): string;
  safe(text: string, info: object): string;
}
type Link = MdNode & { url: string; title?: string | null };

const wordsOf = (node: Link) => (node.children?.length === 1 && node.children[0]!.type === "text" ? (node.children[0]!.value ?? "") : null);
const apart = (char: string) => char === "" || /\s$/.test(char);

/** An address that is its own text and can stand without brackets. */
function isPlain(node: Link): boolean {
  const words = wordsOf(node);
  if (node.title || !words || !leadsTo(words, node.url)) return false;
  if (node.url === `mailto:${words}`) return PLAIN_MAIL.test(words);
  return (words === node.url || /^www\./i.test(words)) && PLAIN.test(node.url) && !/[.,:;!?'"_]$/.test(words);
}

/** Whether what follows ends the address: a space, or the full stop, comma or bracket of the sentence around it. */
function endsHere(node: Link, parent: MdNode | undefined, after: string): boolean {
  if (apart(after)) return true;
  const rest = parent?.children?.slice(parent.children.indexOf(node) + 1) ?? [];
  const next = rest[0]?.type === "text" ? (rest[0].value ?? "") : "";
  return /^[.,;:!?)]+\s/.test(next) || (rest.length === 1 && /^[.,;:!?)]+$/.test(next));
}

/** Whether every round bracket in `url` is closed, and none more than a few deep. */
function inPairs(url: string): boolean {
  let open = 0;
  for (const char of url) {
    if (char === "(") open++;
    if (char === ")") open--;
    if (open < 0 || open > 8) return false;
  }
  return open === 0;
}

/** An address as people write it: brackets in pairs, as in many of Wikipedia's, end no link, and an `&` is itself unless it begins the name of a character. */
function withoutSpareEscapes(escaped: string, url: string): string {
  const plain = escaped.replace(/\\&(?!#?[a-z0-9]+;)/gi, "&");
  return inPairs(url) ? plain.replace(/\\([()])/g, "$1") : plain;
}

/** Writes a link: a bare address, `<address>`, or `[words](address)`. */
export function writeLink(node: Link, parent: MdNode | undefined, state: WriteState, info: { before: string; after: string }): string {
  if (isPlain(node) && (apart(info.before) || info.before === "(") && endsHere(node, parent, info.after)) return wordsOf(node)!;
  const tracker = state.createTracker(info);
  const words = wordsOf(node);
  const own = !node.title && (words === node.url || `mailto:${words}` === node.url) && /^[a-z][a-z+.-]+:/i.test(node.url) && !/[\0- <>\u007F]/.test(node.url);
  if (own) return `<${words}>`;
  const exit = state.enter("link");
  const leaveLabel = state.enter("label");
  let out = tracker.move("[");
  out += tracker.move(state.containerPhrasing(node, { before: out, after: "](", ...tracker.current() }));
  out += tracker.move("](");
  leaveLabel();
  const bracketed = (!node.url && Boolean(node.title)) || /[\0- \u007F]/.test(node.url);
  const leaveAddress = state.enter(bracketed ? "destinationLiteral" : "destinationRaw");
  const escaped = state.safe(node.url, { before: bracketed ? "<" : out, after: bracketed ? ">" : node.title ? " " : ")", ...tracker.current() });
  const address = bracketed || node.url.includes("\\") ? escaped : withoutSpareEscapes(escaped, node.url);
  out += tracker.move(bracketed ? `<${address}>` : address);
  leaveAddress();
  if (node.title) {
    const leaveTitle = state.enter("titleQuote");
    out += tracker.move(' "');
    out += tracker.move(state.safe(node.title, { before: out, after: '"', ...tracker.current() }));
    out += tracker.move('"');
    leaveTitle();
  }
  out += tracker.move(")");
  exit();
  return out;
}
/** The character a link starts with, for the text before it. */
writeLink.peek = (node: Link) => (isPlain(node) ? wordsOf(node)![0]! : wordsOf(node) === node.url ? "<" : "[");
