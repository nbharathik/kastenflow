// Links in the text of a page. Words typed after a link are not part of it; an
// address standing alone is written as just that, as people type it, and
// `[words](address)` typed out becomes the link it says.

import { linkSchema } from "@milkdown/kit/preset/commonmark";
import { InputRule } from "@milkdown/kit/prose/inputrules";
import { $inputRule } from "@milkdown/kit/utils";

import { isKastenLink } from "../../../../lib/kasten-links";
import type { MdNode } from "./mdast";

/** The editor's own link blanks every address it does not know, on the screen and in what is copied. One to a place in the
 * vault only ever opens something, so it is left as it is. */
export const linkEndsAtItsEnd = linkSchema.extendSchema((prev) => (ctx) => {
  const link = prev(ctx);
  return {
    ...link,
    inclusive: false,
    toDOM: (mark, inline) => {
      const out = link.toDOM!(mark, inline);
      const href: unknown = mark.attrs.href;
      return typeof href === "string" && isKastenLink(href) ? ["a", { ...(out as [string, object])[1], href: href.trim() }] : out;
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
      if (state.doc.rangeHasMark(start, words.to, state.schema.marks.inlineCode!) || state.doc.rangeHasMark(words.from, words.to, link)) return null;
      // The last `)` is not in the page yet.
      const tr = state.tr.delete(words.to, end).delete(start, words.from);
      return tr.addMark(start, start + match[1]!.length, link.create({ href })).setStoredMarks($start.marks());
    }),
);

/** Addresses GitHub's Markdown reads as a link wherever they stand between spaces. */
const PLAIN = /^https?:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#](?:[^\s<>()[\]*|\\`&~]|&(?![a-z0-9]+;?$))*)?$/i;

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
const isPlain = (node: Link) => !node.title && wordsOf(node) === node.url && PLAIN.test(node.url) && !/[.,:;!?'"_]$/.test(node.url);

/** Whether what follows ends the address: a space, or the full stop, comma or bracket of the sentence around it. */
function endsHere(node: Link, parent: MdNode | undefined, after: string): boolean {
  if (apart(after)) return true;
  const rest = parent?.children?.slice(parent.children.indexOf(node) + 1) ?? [];
  const next = rest[0]?.type === "text" ? (rest[0].value ?? "") : "";
  return /^[.,;:!?)]+\s/.test(next) || (rest.length === 1 && /^[.,;:!?)]+$/.test(next));
}

/** Writes a link: a bare address, `<address>`, or `[words](address)`. */
export function writeLink(node: Link, parent: MdNode | undefined, state: WriteState, info: { before: string; after: string }): string {
  if (isPlain(node) && (apart(info.before) || info.before === "(") && endsHere(node, parent, info.after)) return node.url;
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
  const address = state.safe(node.url, { before: bracketed ? "<" : out, after: bracketed ? ">" : node.title ? " " : ")", ...tracker.current() });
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
writeLink.peek = (node: Link) => (isPlain(node) ? "h" : wordsOf(node) === node.url ? "<" : "[");
