// Saves a board, a section or what is picked as a PNG, an SVG or a PDF in the
// person's downloads, or puts it on the clipboard. The vault is not touched.

import type { BoardNode } from "../../../../../lib/vault/types";
import { pngOfSvg, sizeOfSvg } from "../../../../diagrams/picture";
import { useWorkspace } from "../../../../workspace/store";
import { slides } from "../../model/slides";
import type { BoardController } from "../controller";
import { drawBoard, type Shown } from "./draw";
import { DARK, LIGHT } from "./look";
import { sceneOf, type Part } from "./part";
import { LONGEST_PAGE, pdfOf, type PdfPage } from "./pdf";
import { wordsOf } from "./pdf-words";
import { shownOn } from "./shown";
import { measurer } from "./words";

export type Kind = "png" | "svg" | "pdf";

export interface Wish {
  part: Part;
  kind: Kind;
  dark: boolean;
  /** A PDF with each section on a page of its own. */
  pages?: boolean;
}

/** The longest side of a drawn picture in pixels: more than this some windows will not draw. */
const LONGEST_SIDE = 8_000;

interface Drawn {
  svg: string;
  failed: number;
}

async function drawPart(board: BoardController, part: Part, dark: boolean): Promise<Drawn | null> {
  const scene = sceneOf(board.doc, part);
  if (!scene) return null;
  const { shown, failed } = await shownOn(board, scene.nodes);
  return { svg: drawBoard({ ...scene, shown }, dark ? DARK : LIGHT, measurer()), failed };
}

/** The picture as a JPEG on a page of its size, at twice the board's sharpness. */
async function pageOf(svg: string): Promise<PdfPage> {
  const png = await pngOfSvg(svg, 2, LONGEST_SIDE);
  const bitmap = await createImageBitmap(new Blob([png as BlobPart], { type: "image/png" }));
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.92));
  if (!blob) throw new Error("This window cannot draw a PDF");
  const size = sizeOfSvg(svg) ?? { w: canvas.width / 2, h: canvas.height / 2 };
  const scale = Math.min(0.75, LONGEST_PAGE / Math.max(size.w, size.h));
  return { words: wordsOf(svg, scale), jpeg: new Uint8Array(await blob.arrayBuffer()), pixels: { width: canvas.width, height: canvas.height }, points: { width: size.w * scale, height: size.h * scale } };
}

const nameFor = (board: BoardController, part: Part) => {
  const label = part.of === "section" ? board.node(part.id)?.label?.trim() : undefined;
  // eslint-disable-next-line no-control-regex
  return (label || board.title).replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || "Whiteboard";
};

const missing = (failed: number) => (failed === 0 ? "" : failed === 1 ? ". One picture on it could not be drawn, so its name is there" : `. ${failed} pictures on it could not be drawn, so their names are there`);

/** Saves the picture and says where. False when it could not be made. */
export async function savePicture(board: BoardController, wish: Wish): Promise<boolean> {
  try {
    // Words of an open field are on it too.
    await board.flush();
    const parts: Part[] = wish.kind === "pdf" && wish.pages ? slides(board.doc.nodes).map((section) => ({ of: "section", id: section.id })) : [wish.part];
    const drawn: Drawn[] = [];
    for (const part of parts) {
      const one = await drawPart(board, part, wish.dark);
      if (one) drawn.push(one);
    }
    const first = drawn[0];
    if (!first) {
      board.deps.toast("There is nothing here to draw yet");
      return false;
    }
    const name = nameFor(board, wish.pages ? { of: "all" } : wish.part);
    let bytes: Uint8Array;
    if (wish.kind === "svg") bytes = new TextEncoder().encode(first.svg);
    else if (wish.kind === "png") bytes = await pngOfSvg(first.svg, 2, LONGEST_SIDE);
    else {
      const pages: PdfPage[] = [];
      for (const one of drawn) pages.push(await pageOf(one.svg));
      bytes = pdfOf(name, pages);
    }
    const type = { png: "image/png", svg: "image/svg+xml", pdf: "application/pdf" }[wish.kind];
    const client = useWorkspace.getState().client;
    if (!client) throw new Error("no vault is open");
    const where = await client.saveDownload(`${name}.${wish.kind}`, bytes, type);
    board.deps.toast(`Saved ${where}${missing(drawn.reduce((sum, one) => sum + one.failed, 0))}`);
    return true;
  } catch (err) {
    board.deps.toast(`The picture could not be made: ${err instanceof Error ? err.message : String(err)}`, "failed");
    return false;
  }
}

/** Puts the picture on the clipboard, to paste where one goes. */
export async function copyPictureOf(board: BoardController, part: Part, dark: boolean): Promise<boolean> {
  try {
    if (typeof ClipboardItem === "undefined" || !navigator.clipboard?.write) throw new Error("this window cannot copy an image");
    await board.flush();
    const drawn = await drawPart(board, part, dark);
    if (!drawn) {
      board.deps.toast("There is nothing here to draw yet");
      return false;
    }
    const png = await pngOfSvg(drawn.svg, 2, LONGEST_SIDE);
    await navigator.clipboard.write([new ClipboardItem({ "image/png": new Blob([png as BlobPart], { type: "image/png" }) })]);
    board.deps.toast(`Copied the picture${missing(drawn.failed)}`);
    return true;
  } catch (err) {
    board.deps.toast(`The picture could not be copied: ${err instanceof Error ? err.message : String(err)}`, "failed");
    return false;
  }
}

/** Draws parts of the board to look at in the dialog: an address for each, empty when there is nothing to draw. What things show is
 * read once for as long as the dialog is open, so another choice is there at once. */
export function previewer(board: BoardController): (part: Part, dark: boolean) => Promise<string> {
  const known = new Map<string, Promise<Shown | undefined>>();
  const look = (node: BoardNode) => {
    const being = known.get(node.id) ?? shownOn(board, [node], true).then(({ shown }) => shown.get(node.id));
    known.set(node.id, being);
    return being;
  };
  return async (part, dark) => {
    const scene = sceneOf(board.doc, part);
    if (!scene) return "";
    const shown = new Map<string, Shown>();
    await Promise.all(scene.nodes.map(async (node) => {
      const what = await look(node);
      if (what) shown.set(node.id, what);
    }));
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(drawBoard({ ...scene, shown }, dark ? DARK : LIGHT, measurer()))}`;
  };
}
