// Tools for making files, for the app's own exports as well as the deck's. They load with an export, never with the window.

export { crc32, zipStored, type ZipEntry } from "./export/zip.ts";
export { classesOf, familiesUsed, fontUrl, katexStyles, readFont, readKatexSheet, type FontReader, type KatexFace, type KatexSheet, type KatexStyleOptions } from "./export/katex-css.ts";
export { PdfDocument, type Bookmark, type PdfInfo, type PdfPicture } from "./export/pdf/document.ts";
export { boxPath, PdfPage, type Box, type Corners, type HiddenWord, type LinkTo, type Paint } from "./export/pdf/page.ts";
export { TextFont } from "./export/pdf/text-font.ts";
export { Tag, type TagType } from "./export/pdf/structure.ts";
export { jpegHead, type JpegHead } from "./export/pdf/images.ts";
export { readFontFile, type FontFile } from "./export/pdf/font-file.ts";
export { svgPath } from "./export/pdf/svg-path.ts";
export { num as pdfNumber } from "./export/pdf/objects.ts";
export type { Face } from "./export/pdf/faces.ts";
/** The font files a PDF can be written in, by family and cut. */
export const pdfFaces = () => import("./export/pdf/faces.ts").then((m) => m.FACES);
