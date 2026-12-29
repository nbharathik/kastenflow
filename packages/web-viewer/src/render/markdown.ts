// Markdown as the desktop app's editor reads it: the same parser, with GitHub's
// tables, to-dos, footnotes and strikethrough, maths and `[[links]]`.

import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { mathFromMarkdown } from "mdast-util-math";
import { gfm } from "micromark-extension-gfm";
import { math } from "micromark-extension-math";

import { parseInPieces, WHOLE } from "./pieces";
import { wikiFromMarkdown, wikiSyntax } from "./wikilink";

/** A node of the parser's tree, with the fields this renderer reads. */
export interface Md {
  type: string;
  children?: Md[];
  value?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  depth?: number;
  ordered?: boolean | null;
  start?: number | null;
  spread?: boolean | null;
  checked?: boolean | null;
  lang?: string | null;
  meta?: string | null;
  align?: ("left" | "right" | "center" | null)[] | null;
  url?: string;
  title?: string | null;
  alt?: string | null;
  identifier?: string;
  label?: string | null;
  referenceType?: string;
  embed?: boolean;
}

/** Reads Markdown, a long text in pieces. */
export const parseMarkdown = (text: string): Md => (text.length > WHOLE ? parseInPieces(text, parseWhole) : parseWhole(text));

export function parseWhole(text: string): Md {
  return fromMarkdown(text, {
    extensions: [gfm(), math(), wikiSyntax],
    mdastExtensions: [gfmFromMarkdown(), mathFromMarkdown(), wikiFromMarkdown],
  }) as unknown as Md;
}

/** The text a node was read from. */
export function sourceOf(node: Md, src: string): string {
  const from = node.position?.start.offset;
  const to = node.position?.end.offset;
  return from === undefined || to === undefined ? (node.value ?? "") : src.slice(from, to);
}
