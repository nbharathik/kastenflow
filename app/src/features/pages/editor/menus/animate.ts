// What the menus of a page offer for animations: pick a ready one, ask AI for one, write one by hand, or make one of the picked
// text. Each opens its dialog (features/animations/open.ts); what comes of it lands where it was asked for.

import type { Node } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";

import { askForAnimation, openAnimationGallery, writeAnimationByHand } from "../../../animations/open";
import { animationPlace } from "../blocks/animation-block";
import { activePath } from "../../../chat/open-pages";

export type AnimationChoice = "pick" | "ask" | "write";

/** The most text that goes along with a request, in characters. */
const MOST_CONTEXT = 3000;

/** The page the text is from: the one in front, whose menu it is. */
const pageOf = () => activePath() ?? "";

/** The heading `pos` stands under and the text around it, up to the next heading: what an animation there is likely about. */
export function textAround(doc: Node, pos: number): string {
  const parts: { text: string; heading: boolean; end: number }[] = [];
  doc.forEach((child, offset) => {
    parts.push({ text: child.textBetween(0, child.content.size, "\n", " ").trim(), heading: child.type.name === "heading", end: offset + child.nodeSize });
  });
  const found = parts.findIndex((part) => pos < part.end);
  const at = found < 0 ? parts.length - 1 : found;
  let first = at;
  while (first > 0 && !parts[first]?.heading) first--;
  let last = at + 1;
  while (last < parts.length && !parts[last]!.heading) last++;
  const text = (from: number, to: number) => parts.slice(from, to).map((part) => part.text).filter(Boolean).join("\n\n");
  const heading = parts[first]?.heading ? parts[first]!.text : "";
  // Of a long section, the end of what stands before and the start of what follows.
  const before = text(heading ? first + 1 : first, at + 1).slice(-MOST_CONTEXT / 2);
  const after = text(at + 1, last).slice(0, MOST_CONTEXT / 2);
  return [heading, before, after].filter(Boolean).join("\n\n");
}

/** Runs a choice of the slash menu for the place at `pos`. */
export function startAnimation(view: EditorView, choice: AnimationChoice, pos: number): void {
  const insert = animationPlace(view, pos);
  if (choice === "pick") return openAnimationGallery({ insert });
  if (choice === "write") return writeAnimationByHand(insert);
  const context = textAround(view.state.doc, pos);
  askForAnimation({ insert, ...(context ? { context, page: pageOf() } : {}) });
}

/** Asks for an animation about the text between `from` and `to`, to stand under it. */
export function animateText(view: EditorView, from: number, to: number): void {
  const context = view.state.doc.textBetween(from, to, "\n", " ").trim().slice(0, MOST_CONTEXT);
  askForAnimation({ context, page: pageOf(), insert: animationPlace(view, to) });
}
