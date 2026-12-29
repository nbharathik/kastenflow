// A highlight, in a PDF or on a page kept from the web, as its popup and its
// place in a list need it: the same words, colour, comment and card, and the
// same things to do with it, whichever kind it is.

import { pdfLink } from "../../lib/kasten-links";
import type { TextHighlight } from "../../lib/vault/annotation-types";
import type { Highlight, HighlightColor } from "../../lib/vault/source-types";
import type { NoteFile } from "../../lib/vault/types";
import { colorOf } from "../sources/colors";
import { partsOf, rootOf, sourceTitle, useSources } from "../sources/store";
import { useWorkspace } from "../workspace/store";
import { noteAt } from "../workspace/tree";
import { copyMarkLink, copyWords, editMark, markCard, removeMark } from "./page-marks";

export type HighlightTarget = { kind: "pdf"; source: string; highlight: Highlight } | { kind: "page"; note: string; highlight: TextHighlight };

export interface Mark {
  id: string;
  text: string;
  color: HighlightColor;
  comment: string;
  /** The path of its card, once made. */
  card: string | null;
}

/** The parts of a passage over several pages as the one highlight they are to the person: the first, with all the words. */
export function wholeOf(parts: readonly Highlight[]): Highlight | null {
  const first = parts.find((h) => rootOf(h) === h.id) ?? parts[0];
  return first ? { ...first, text: parts.length > 1 ? parts.map((h) => h.text).join(" ") : first.text } : null;
}

export function markOf(target: HighlightTarget, list: readonly Highlight[]): Mark {
  if (target.kind === "page") {
    const { id, anchor, color, comment, card } = target.highlight;
    return { id, text: anchor.quote, color: colorOf(color), comment: comment ?? "", card: card ?? null };
  }
  const { id, text, color, comment, card } = wholeOf(partsOf(list, target.highlight.id)) ?? target.highlight;
  return { id, text, color: colorOf(color), comment: comment ?? "", card };
}

/** Changes the colour or the comment; false when that did not work (it is said). */
export async function editTarget(target: HighlightTarget, id: string, edit: { color?: HighlightColor; comment?: string }): Promise<boolean> {
  if (target.kind === "page") return editMark(target.note, id, edit);
  return (await useSources.getState().edit(target.source, id, edit)) !== null;
}

/** Takes it away, with a notice that offers Undo. */
export const removeTarget = (target: HighlightTarget, id: string): Promise<boolean> =>
  target.kind === "page" ? removeMark(target.note, target.highlight) : useSources.getState().remove(target.source, id);

export const cardOf = (target: HighlightTarget, id: string): Promise<NoteFile | null> => (target.kind === "page" ? markCard(target.note, id) : useSources.getState().card(target.source, id));

export function copyLink(target: HighlightTarget, id: string): void {
  if (target.kind === "page") copyMarkLink(target.note, id);
  else copyWords(pdfLink(target.source, target.highlight.page, id), "Copied the link to this highlight");
}

/** Asks the chat to explain it. The chat loads when it is first asked. */
export async function explainTarget(target: HighlightTarget, mark: Mark): Promise<void> {
  const { runInChat } = await import("../chat/run-action");
  if (target.kind === "pdf") {
    const { MAX_PAGES, pdfChip } = await import("../sources/reader/ai-context");
    const { list, highlights } = useSources.getState();
    const title = sourceTitle(list, target.source);
    // A passage over several pages goes along whole.
    const found = partsOf(highlights[target.source] ?? [], mark.id);
    const parts = (found.length > 0 ? found : [target.highlight]).slice(0, MAX_PAGES);
    return void (await runInChat("explain", [pdfChip(target.source, title, parts.map((h) => h.page), parts.map((h) => h.id), 1)]));
  }
  const { noteChip } = await import("../chat/context");
  const note = noteAt(useWorkspace.getState().notes, target.note);
  await runInChat("explain", note ? [noteChip(note)] : [], mark.text);
}
