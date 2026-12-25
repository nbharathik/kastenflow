// Pictures on their way into the PDF: a photograph as it is, anything else drawn sharp on the ground it stands on.

import { jpegHead, type Paint, type PdfDocument, type PdfPicture } from "@kasten-slides/react/export-kit";

import { withImage } from "../pictures";
import type { Asset } from "../types";
import { cssOf } from "./colour";

/** Pixels to a CSS pixel on paper: about 290 to the inch. */
const SHARP = 3;
/** The most pixels a drawing may have. */
const MOST = 9_000_000;
/** A JPEG up to this size goes in as it is, however many pixels it has. */
const SMALL = 500_000;

const quality = 0.92;

/** The bytes of a canvas, given back by the browser off the window's own thread. */
const encoded = (canvas: HTMLCanvasElement, type: string): Promise<Uint8Array | null> =>
  new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : resolve(null)), type, quality);
  });

const pixelsAcross = (b: Uint8Array): number => ((b[16]! << 24) | (b[17]! << 16) | (b[18]! << 8) | b[19]!) >>> 0;

/** The pictures of one file. One that is shown twice at the same size is in it once. */
export class Pictures {
  private known = new Map<Asset, Map<string, Promise<PdfPicture | null>>>();

  constructor(private readonly pdf: PdfDocument) {}

  embedded(asset: Asset, width: number, height: number, ground: Paint): Promise<PdfPicture | null> {
    const own = this.known.get(asset) ?? new Map<string, Promise<PdfPicture | null>>();
    this.known.set(asset, own);
    const key = [Math.round(width), Math.round(height), ground.join()].join("|");
    let made = own.get(key);
    if (!made) own.set(key, (made = embedded(this.pdf, asset, width, height, ground)));
    return made;
  }
}

/** The picture as it can be used in the file, shown `width` x `height` CSS pixels large; null when this browser cannot read it. */
async function embedded(pdf: PdfDocument, asset: Asset, width: number, height: number, ground: Paint): Promise<PdfPicture | null> {
  const enough = width * SHARP * 1.15;
  if (asset.type === "image/jpeg") {
    const head = jpegHead(asset.bytes);
    if (head?.orientation === 1 && (head.width <= enough || asset.bytes.length <= SMALL)) {
      const whole = await pdf.picture(asset.bytes);
      if (whole) return whole;
    }
  } else if (asset.type === "image/png" && pixelsAcross(asset.bytes) <= enough) {
    const whole = await pdf.picture(asset.bytes);
    if (whole) return whole;
  }
  const drawing = asset.type === "image/svg+xml";
  const most = Math.min(SHARP, Math.sqrt(MOST / (width * height)));
  const upright = asset.type !== "image/jpeg" || jpegHead(asset.bytes)?.orientation === 1;
  if (!drawing && upright && asset.width && typeof createImageBitmap === "function") {
    const by = Math.min(most, asset.width / width);
    try {
      // Read and made smaller by the browser beside the window's own work.
      const map = await createImageBitmap(new Blob([asset.bytes as BlobPart], { type: asset.type }), { resizeWidth: Math.max(1, Math.round(width * by)), resizeHeight: Math.max(1, Math.round(height * by)), resizeQuality: "high" });
      try {
        return await repacked(pdf, asset.type, map, map.width, map.height, ground);
      } finally {
        map.close();
      }
    } catch {
      // Not every browser reads every kind this way; the usual way is next.
    }
  }
  return withImage(asset, (image) => {
    const by = Math.min(most, drawing ? Infinity : Math.max(image.naturalWidth / width, 0.01));
    return repacked(pdf, asset.type, image, Math.max(1, Math.round(width * by)), Math.max(1, Math.round(height * by)), ground);
  });
}

/** Draws a picture on its ground and packs it as a JPEG, or a PNG where every edge counts. */
async function repacked(pdf: PdfDocument, type: string, source: CanvasImageSource, width: number, height: number, ground: Paint): Promise<PdfPicture | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) return null;
    context.fillStyle = cssOf(ground);
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    const photo = /jpeg|webp|avif/.test(type);
    let bytes = await encoded(canvas, photo ? "image/jpeg" : "image/png");
    // A photograph kept as a PNG is many times larger than it need be.
    if (bytes && !photo && type !== "image/svg+xml" && bytes.length > 1_500_000) {
      const smaller = await encoded(canvas, "image/jpeg");
      if (smaller && smaller.length * 3 < bytes.length) bytes = smaller;
    }
    const whole = bytes && (await pdf.picture(bytes));
    if (whole) return whole;
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    return await pdf.pixels(data, canvas.width, canvas.height);
  } catch {
    // A canvas the browser will not let be read (WebKit after some drawings): the picture's words stand in its place.
    return null;
  } finally {
    // The pixels are given back now, not when the browser next tidies up.
    canvas.width = canvas.height = 0;
  }
}

export interface DrawnText {
  picture: PdfPicture;
  /** How far the drawing reaches beyond the words, and above their line. */
  side: number;
  above: number;
  width: number;
  height: number;
}

/** Text no font of the paper has (emoji, Chinese, Arabic), drawn by the browser with the computer's fonts. */
export async function drawnText(pdf: PdfDocument, page: Document, text: string, font: string, size: number, width: number, colour: string, rtl: boolean): Promise<DrawnText | null> {
  const side = size * 0.25;
  const above = size * 1.15;
  const box = { width: width + side * 2, height: size * 1.65 };
  const by = Math.min(4, Math.max(SHARP, 60 / size), Math.sqrt(MOST / (box.width * box.height)));
  const canvas = page.createElement("canvas");
  canvas.width = Math.ceil(box.width * by);
  canvas.height = Math.ceil(box.height * by);
  try {
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.scale(by, by);
    context.font = font;
    context.fillStyle = colour;
    context.textAlign = "left";
    context.textBaseline = "alphabetic";
    context.direction = rtl ? "rtl" : "ltr";
    context.fillText(text, side, above);
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    const picture = await pdf.pixels(data, canvas.width, canvas.height);
    return { picture, side, above, width: canvas.width / by, height: canvas.height / by };
  } finally {
    canvas.width = canvas.height = 0;
  }
}
