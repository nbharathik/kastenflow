// What a paste does with what the clipboard holds, whichever way it was read (a paste event, or the menu's asking the browser):
//   blocks or slides Kasten copied    go on the slide, or after the slide, as a copy does
//   blocks copied from a page         what they are (a table, a formula, words), which remembers the page; Paste in place keeps the words
//   the cells of a spreadsheet        a table; Paste in place keeps the words
//   a picture                         the empty picture slot, else a picture on the slide, where the pointer is
//   words, or the words of HTML       a text box there, or the words of the empty slot that is picked
//   one web address                   an embed there (a video's player for a video site); Paste in place keeps the words
// With the pointer not over the slide they go where `placement.ts` finds a place: an empty slot that suits, else the free place.

import { singleLinkOf } from "../../embed/embed-url.ts";
import { pointerOf } from "../canvas/pointer.ts";
import { insertImageFiles } from "../commands/insert.ts";
import type { CommandContext } from "../commands/types.ts";
import { putBlocks } from "../from-page/put.ts";
import { insertComposite, shownSlide } from "../insert-composite.ts";
import { slotToFill } from "../placement.ts";
import { insertTable } from "../table/new-table.ts";
import { type ClipContents, picturesOfHtml, wordsOfHtml } from "./format.ts";
import { pasteWords } from "./paste-words.ts";
import { placeFor } from "./place.ts";
import { cellsFromContents, tableOfText, textsOfHtml } from "./table.ts";
import { tooLong } from "./too-long.ts";

export interface PasteOptions {
  /** Keep the place the blocks were copied from (Paste in place), instead of stepping from it. */
  inPlace?: boolean;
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
    session.slideClipboard.paste(clip);
    return;
  }
  if (clip?.kind === "elements") {
    session.clipboard.pasteElements(clip, options.inPlace === undefined ? {} : { inPlace: options.inPlace });
    return;
  }
  const at = pointerOf(ui).slidePoint() ?? undefined;
  // A lone web address is an embed below, wherever it was copied.
  if (contents.blocks && !options.inPlace && singleLinkOf(contents.text.trim()) === null) {
    await putBlocks(session, contents.blocks, at);
    return;
  }
  // Before the pictures: a spreadsheet puts a picture of the cells on the clipboard too.
  const plain = options.inPlace ? null : tableOfText(contents.text);
  const cells = plain && (textsOfHtml(contents.html) ?? plain);
  if (cells) {
    if (!tooLong(session, contents.text)) insertTable(session, { texts: cells }, at);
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
    insertComposite(session, "embed", { address: link }, at);
    return;
  }
  pasteWords(session, words, at);
}
