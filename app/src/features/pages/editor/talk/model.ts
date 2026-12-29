// What a talk keeps in its page: HTML comments on lines of their own, which
// every other editor hides.
//
//   ## What a tool is
//
//   <!-- look: steps -->
//
//   <!-- say -->
//
//   A block that is said, not shown on the slide.
//
// In the document such a comment is a paragraph of the page itself that holds
// nothing but the comment. Inside a list, a quote or a column it is a plain
// comment, as it is for the columns' markers.

import type { Node, Schema } from "@milkdown/kit/prose/model";

import { parseWikiTarget } from "../links";

export type TalkComment = { kind: "say" | "show" } | { kind: "look"; looks: string[] };

/** A comment that says something of a talk, as the file writes it. */
export const COMMENT = /^<!--[ \t]*(?:(say|show)|look[ \t]*:([^<>\r\n]*?))[ \t]*-->$/i;

/** The raw HTML a paragraph is, when it is nothing else. */
function htmlOf(node: Node): string | null {
  const only = node.childCount === 1 && node.type.name === "paragraph" ? node.firstChild! : null;
  return only?.type.name === "html" ? String(only.attrs.value).trim() : null;
}

/** What `node` says of a talk, or null when it is anything else. */
export function commentOf(node: Node): TalkComment | null {
  const found = COMMENT.exec(htmlOf(node) ?? "");
  if (!found) return null;
  if (found[1]) return { kind: found[1].toLowerCase() as "say" | "show" };
  return { kind: "look", looks: found[2]!.split(",").map((look) => look.trim().toLowerCase()) };
}

export const isTalkComment = (node: Node): boolean => commentOf(node) !== null;
export const isLook = (node: Node): boolean => commentOf(node)?.kind === "look";
export const isSide = (node: Node): boolean => isTalkComment(node) && !isLook(node);

/** An empty line, which the file does not have. */
export const isBlankLine = (node: Node): boolean => node.type.name === "paragraph" && node.childCount === 0;

/** Whether a block of the page is one a slide counts: no comment of any kind, and no empty line. */
export const counts = (node: Node): boolean => !isBlankLine(node) && !(htmlOf(node)?.startsWith("<!--") ?? false);

/** A comment as a block of the page. */
export function commentNode(schema: Schema, words: string): Node {
  return schema.nodes.paragraph!.create(null, schema.nodes.html!.create({ value: `<!-- ${words} -->` }));
}

/** The words of a `look` comment for `looks`, one for each part of the slide; null when all are the usual one. */
export function lookWords(looks: readonly string[]): string | null {
  const kept = looks.map((look) => (look === "auto" ? "" : look.trim()));
  while (kept.length > 0 && kept[kept.length - 1] === "") kept.pop();
  return kept.length === 0 ? null : `look: ${kept.map((look) => look || "auto").join(", ")}`;
}

/** Whether a slide, or a part of the talk, begins with this block. */
export const startsSection = (node: Node): boolean => node.type.name === "heading" && Number(node.attrs.level) <= 2;

/** Whether a block can go to the other side: anything with words or a picture but the headings slides begin with. */
export const canChange = (node: Node): boolean => counts(node) && !startsSection(node) && node.type.name !== "hr";

/** The say or show comments that count for the block at `index`, the nearest first. Empty lines are not in the file, so they part nothing. */
export function sidesBefore(doc: Node, index: number): number[] {
  const found: number[] = [];
  for (let i = index - 1; i >= 0; i--) {
    const node = doc.child(i);
    if (isBlankLine(node) || isLook(node)) continue;
    if (!isSide(node)) break;
    found.push(i);
  }
  return found;
}

/** A paragraph's words as they read, for the rule. */
export function plainText(node: Node): string {
  return node.textBetween(0, node.content.size, " ", (leaf) => {
    if (leaf.type.name === "wiki_link") {
      if (leaf.attrs.embed) return "";
      const target = parseWikiTarget(String(leaf.attrs.value));
      return target.alias || target.title;
    }
    if (leaf.type.name === "math_inline") return String(leaf.attrs.value);
    return leaf.type.name === "hardbreak" ? " " : "";
  });
}

/** Tells by a paragraph's words whether it is said. */
export type Rule = (text: string) => boolean;

/** Whether the block would be said had nobody chosen: only a paragraph can be. */
export const saidByRule = (node: Node, rule: Rule): boolean => node.type.name === "paragraph" && counts(node) && rule(plainText(node));

/** Whether the block at `index` is said. */
export function isSaid(doc: Node, index: number, rule: Rule): boolean {
  const chosen = sidesBefore(doc, index)[0];
  return chosen === undefined ? saidByRule(doc.child(index), rule) : commentOf(doc.child(chosen))!.kind === "say";
}

/** Where the child `index` of the page starts. */
export const posOf = (doc: Node, index: number): number => doc.resolve(0).posAtIndex(index, 0);
