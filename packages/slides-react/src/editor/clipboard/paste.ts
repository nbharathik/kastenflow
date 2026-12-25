// What a paste does with what the clipboard holds, whichever way it was read (a paste event, or the menu's asking the browser):
//   blocks or slides Kasten copied    go on the slide, or after the slide, as a copy does
//   blocks copied from a page         what they are (a table, a formula, words), which remembers the page; Paste in place keeps the words
//   a table, cells of a spreadsheet   a table on the slide, where the pointer is
//   a picture                         a picture there
//   one web address                   an embed there (a video's player for a video site)
//   code                              a code block there
//   an outline with headings          a slide for each heading, after the slide shown
//   words, or the words of HTML       a text box there (a list, when they are one), or the words of the empty slot that is picked
// Each is one step of undo. Paste in place (Ctrl+Shift+V) keeps words as words, whatever they look like. With the pointer not over the
// slide they go where `placement.ts` finds a place: an empty slot that suits, else the free place.

import { singleLinkOf } from "../../embed/embed-url.ts";
import { isEmptyPlaceholder } from "../canvas/empty.ts";
import { hitAt, itemsOf } from "../canvas/geometry.ts";
import { pointerOf } from "../canvas/pointer.ts";
import { insertImageFiles } from "../commands/insert.ts";
import type { CommandContext } from "../commands/types.ts";
import { putBlocks } from "../from-page/put.ts";
import { slotUnder } from "../gallery/pictures.ts";
import { insertComposite, shownSlide } from "../insert-composite.ts";
import { slotToFill } from "../placement.ts";
import type { EditorSession } from "../session/session.ts";
import { insertTable } from "../table/new-table.ts";
import { type ClipContents, picturesOfHtml, wordsOfHtml } from "./format.ts";
import { codeOf, insertCode } from "./paste-code.ts";
import { hasHeadings, slidesOf } from "./paste-slides.ts";
import { tableOf } from "./paste-table.ts";
import { offerOwnLook } from "./look-offer.ts";
import { pasteWords } from "./paste-words.ts";
import { placeFor } from "./place.ts";
import { cellsFromContents } from "./table.ts";
import { MOST_TEXT, tooLong } from "./too-long.ts";

export interface PasteOptions {
  /** Keep the place the blocks were copied from (Paste in place), instead of stepping from it. */
  inPlace?: boolean;
  /** Where on the slide what is pasted goes; null for wherever there is room, though the pointer is over the slide. The pointer's place when absent. */
  at?: { x: number; y: number } | null;
}

/**
 * Where at the pointer something goes: nowhere of its own when an empty slot is picked or is under it, which is then what it fills, or
 * when it is over the prompt of a slot for a line of words, which would show through it.
 */
function besideSlots(session: EditorSession, at: { x: number; y: number } | undefined): { x: number; y: number } | undefined {
  if (!at || slotToFill(shownSlide(session), "none")) return undefined;
  const under = slotUnder(session, at);
  if (under) session.select([under.id]);
  const over = hitAt(itemsOf(session), at, 1);
  return under || isEmptyPlaceholder(session.scope.find((element) => element.id === over)) ? undefined : at;
}

/** Pastes `contents` into the editor of `context`. Resolves when it is done; a picture takes a moment to be kept. */
export async function pasteContents(context: CommandContext, contents: ClipContents, options: PasteOptions = {}): Promise<void> {
  const { session, ui } = context;
  const { clip } = contents;
  // With cells picked in a table, what is pasted is cells: the words of a spreadsheet, a table of a page, or cells copied here. Blocks or
  // slides that Kasten copied are not, and a picture is not: they go on as they always do, and the cells are let go.
  if (session.state.cells !== null && session.state.editing === null && placeFor(context) === "cells") {
    if (clip) session.selectCells(null);
    else if (contents.files.length === 0) {
      const cells = cellsFromContents(contents);
      if (cells) {
        session.tables.paste(cells);
        return;
      }
    }
  }
  if (clip?.kind === "slides") {
    offerOwnLook(session, clip, session.slideClipboard.paste(clip));
    return;
  }
  if (clip?.kind === "elements") {
    offerOwnLook(session, clip, session.clipboard.pasteElements(clip, options.inPlace === undefined ? {} : { inPlace: options.inPlace }));
    return;
  }
  const at = (options.at === undefined ? pointerOf(ui).slidePoint() : options.at) ?? undefined;
  // A lone web address is an embed below, wherever it was copied.
  if (contents.blocks && !options.inPlace && singleLinkOf(contents.text.trim()) === null) {
    await putBlocks(session, contents.blocks, at);
    return;
  }
  // Before the pictures: a spreadsheet puts a picture of the cells on the clipboard too.
  const cells = options.inPlace ? null : tableOf(contents);
  if (cells) {
    if (!tooLong(session, contents.text)) insertTable(session, cells.length, cells[0]?.length ?? 0, { cells, at: besideSlots(session, at) });
    return;
  }
  const pictures = contents.files.length > 0 ? contents.files : picturesOfHtml(contents.html);
  if (pictures.length > 0) {
    // An empty place for a picture takes it wherever the pointer happens to be: a paste is not aimed as a drop is.
    const waits = slotToFill(shownSlide(session), "picture")?.type === "image";
    await insertImageFiles(context, pictures, { source: "pasted", ...(at && !waits ? { at } : {}) });
    return;
  }
  const words = contents.text.trim() || wordsOfHtml(contents.html);
  if (!words) return;
  // One web address, and nothing else, is an embed (a video's player for a video site). Paste in place (Ctrl+Shift+V) keeps the words.
  const link = options.inPlace ? null : singleLinkOf(words);
  if (link !== null) {
    insertComposite(session, "embed", { address: link }, besideSlots(session, at));
    return;
  }
  const code = options.inPlace || words.length > MOST_TEXT ? null : codeOf({ ...contents, text: words });
  if (code) {
    insertCode(session, code, besideSlots(session, at));
    return;
  }
  if (!options.inPlace && hasHeadings(words)) {
    slidesOf(session, words);
    return;
  }
  pasteWords(session, words, at);
}
