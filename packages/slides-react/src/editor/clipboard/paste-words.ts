// Pasted words on a slide. They go in the empty text slot that is picked or under the pointer, else where the pointer was, else in the
// first empty slot for text, and only then in a text box of their own, in the free place.

import type { Element, Paragraph, Text } from "@kasten-slides/wasm";

import { placeholderOf } from "../../theme/index.ts";
import { toCodeBlock } from "../canvas/code-slot.ts";
import { slotUnder } from "../gallery/pictures.ts";
import { shownSlide } from "../insert-composite.ts";
import { isEmptyPrompt, slotToFill } from "../placement.ts";
import type { EditorSession } from "../session/session.ts";
import { itemsOf } from "./list-lines.ts";
import { tooLong } from "./too-long.ts";

type TextElement = Extract<Element, { type: "text" }>;

/** Slots whose words are one paragraph: several lines pasted there are one line, and a list goes in the text slot instead. */
const ONE_LINE = /^(title|subtitle|number)$/;

const emptyText = (element: Element | undefined): TextElement | undefined => (element?.type === "text" && !element.locked && isEmptyPrompt(element) ? element : undefined);

/** The empty text slot these lines go in, if one takes them. */
function slotFor(session: EditorSession, lines: number, at?: { x: number; y: number }): TextElement | undefined {
  const { selection } = session.state;
  const picked = selection.length === 1 ? emptyText(session.scope.find((element) => element.id === selection[0])) : undefined;
  const under = at ? emptyText(slotUnder(session, at)) : undefined;
  const first = (): TextElement | undefined => {
    const on = { ...shownSlide(session), selection: [] };
    return emptyText(on.elements.find((element) => element.type === "text" && slotToFill({ ...on, selection: [element.id] }, "none") === element));
  };
  if (picked && lines > 1 && ONE_LINE.test(picked.placeholder ?? "")) return first() ?? picked;
  return picked ?? under ?? (at ? undefined : first());
}

/** The words as the paragraphs of a slot: items of its list, each as far in as its line was, when the slot makes a list. */
function paragraphsOf(lines: readonly string[], slot: { list?: string | null; one: boolean }): Paragraph[] {
  if (slot.one) return [{ runs: [{ t: lines.map((line) => line.trim()).filter(Boolean).join(" ") }] }];
  if (!slot.list) return lines.map((line) => ({ runs: [{ t: line }] }));
  return itemsOf(lines).map(({ words, level, list }) => ({ runs: [{ t: words }], ...(list ? { list: list === "number" ? list : slot.list } : {}), ...(level > 0 ? { level } : {}) }) as Paragraph);
}

/** The lines as a list, when they are one: some have a mark, or stand further in than the one before. Null for lines that are only lines. */
function listOf(lines: readonly string[]): Paragraph[] | null {
  const items = itemsOf(lines);
  const marked = lines.some((line) => /^\s*([-*•◦▪]|\d{1,3}[.)])\s+\S/.test(line));
  if (items.length < 2 || (!marked && items.every((item) => item.level === 0))) return null;
  return items.map(({ words, level, list }) => ({ runs: [{ t: words }], ...(list ? { list } : {}), ...(level > 0 ? { level } : {}) }) as Paragraph);
}

/** Puts the words on the shown slide and selects what holds them. One step of undo. Resolves to its id. */
export function pasteWords(session: EditorSession, words: string, at?: { x: number; y: number }): string[] {
  if (tooLong(session, words)) return [];
  const lines = words.replace(/\r\n?/g, "\n").split("\n");
  const slot = slotFor(session, lines.length, at);
  if (!slot) return session.clipboard.pasteText(words, at, listOf(lines));
  const def = placeholderOf(session.deck.theme, session.slide.layout, slot);
  const text: Text = { ...slot.text, paragraphs: paragraphsOf(lines, { list: def?.list ?? null, one: ONE_LINE.test(slot.placeholder ?? "") }) };
  session.elements.setText(slot.id, text);
  session.setTool("select");
  session.select([slot.id]);
  // Code pasted in the slot for code is a code block, as code typed there is.
  if (def?.style === "code") toCodeBlock(session, session.state.slideId, slot.id);
  return [...session.state.selection];
}
