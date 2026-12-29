// Copy, cut and paste as the menus and buttons ask for them: where the focus was decides whether it is the slides or the blocks (the key
// path has the event, which says it). They write and read the system clipboard through the browser's asynchronous API.

import type { Crop } from "@kasten-slides/wasm";

import type { CommandContext } from "../commands/types.ts";
import { noCrop } from "../aids/crop.ts";
import { cutFor } from "../commands/tidy.ts";
import { readImage } from "../files.ts";
import { coverCrop } from "../gallery/crop.ts";
import { pastedName } from "../gallery/files.ts";
import { selectedElements } from "../session/scope.ts";
import type { EditorState } from "../session/types.ts";
import { picturesOfHtml } from "./format.ts";
import { offerOwnLook } from "./look-offer.ts";
import { pasteContents } from "./paste.ts";
import { type Place, placeFor } from "./place.ts";
import { readSystem, withMemory, writeSystem, writeSystemCells } from "./system.ts";

/**
 * Copies (or cuts) what is selected where the person was: the slides in the filmstrip or the grid, the cells picked in a table, the blocks
 * of the slide otherwise. A menu that is about one of them (the one a right click opens on a slide) says which.
 */
export async function copyHere(context: CommandContext, cut = false, place: Exclude<Place, "own"> = placeFor(context)): Promise<void> {
  const { session } = context;
  if (place === "cells") {
    const texts = session.tables.copy();
    if (!texts) return;
    await writeSystemCells(texts);
    // Emptied only once the copy is on the clipboard.
    if (cut) session.tables.clear();
    return;
  }
  const clip = place === "slides" ? (cut ? session.slideClipboard.cut() : session.slideClipboard.copy()) : cut ? session.clipboard.cut() : session.clipboard.copy();
  if (clip) await writeSystem(clip);
}

/** Pastes what the clipboard holds; blocks keep the place they were copied from with `inPlace`. */
export async function pasteHere(context: CommandContext, inPlace = false): Promise<void> {
  await pasteContents(context, withMemory(await readSystem()), { inPlace });
}

/** The one picture picked that another can take the place of; null when anything else is picked. */
export function replaceable(state: EditorState): string | null {
  const picked = state.selection.length === 1 && state.editing === null ? selectedElements(state)[0] : undefined;
  return picked?.type === "image" && !picked.locked ? picked.id : null;
}

/**
 * Puts the picture on the clipboard, one copied from a slide or from anywhere else, in the stead of the picture picked: at its place and
 * size, cut to its shape where its own is another. One step of undo.
 */
export async function pasteOver({ session }: Pick<CommandContext, "session">): Promise<void> {
  const id = replaceable(session.state);
  const slide = session.state.slideId;
  const old = id === null ? undefined : session.elements.find([id])[0];
  const box = old && session.elements.boxOf(old);
  if (id === null || !box) return;
  const { clip, files, html } = withMemory(await readSystem());
  const copied = clip?.kind === "elements" && clip.elements.length === 1 ? clip.elements[0] : undefined;
  const file = files[0] ?? picturesOfHtml(html)[0];
  let src = "";
  let crop: Crop | null = null;
  if (copied?.type === "image" && copied.src !== "") {
    src = copied.src;
    crop = cutFor(noCrop(copied.crop), { w: copied.w ?? box.w, h: copied.h ?? box.h }, box);
  } else if (file) {
    const { bytes, size } = await readImage(file);
    src = await session.host.addImage(pastedName(file, new Date()), bytes, { source: "pasted" });
    crop = size ? coverCrop(size, box) : null;
  }
  if (!src) return session.host.notify?.("There is no picture on the clipboard. Copy one, then paste it here.");
  session.run(() =>
    session.core.applyBatch([
      ["replace_picture", { slide, id, src }],
      ["patch_elements", { slide, patches: [{ id, patch: { crop: crop && { ...crop } } }] }],
    ]),
  );
}

/** Pastes the slides the clipboard holds after the slides picked, wherever the focus was (the filmstrip's menu is about slides); anything else on it is left. */
export async function pasteSlidesHere(context: CommandContext): Promise<void> {
  const { clip } = withMemory(await readSystem());
  if (clip?.kind === "slides") offerOwnLook(context.session, clip, context.session.slideClipboard.paste(clip));
}

/** Whether something is selected to copy where the person was. */
export function canCopyHere(context: CommandContext | undefined, selection: readonly string[]): boolean {
  return (context !== undefined && placeFor(context) === "slides") || selection.length > 0;
}
