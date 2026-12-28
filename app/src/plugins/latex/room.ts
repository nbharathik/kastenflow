// What fits side by side in an open document's width. The files make way
// first, then the PDF gets narrower, and at last the text and the PDF take
// turns in one place, with a switch in the row above. What the person chose (the
// files open, the panels' widths) stays as it is and comes back with the room.

/** The least the text and the PDF are given beside each other. */
export const MIN_TEXT = 320;
export const MIN_PDF = 260;

export type Pane = "text" | "pdf";

export interface Room {
  /** The files are shown. */
  files: boolean;
  /** Text and PDF take turns. */
  turns: boolean;
  previewWidth: number;
}

interface Wanted {
  treeOpen: boolean;
  treeWidth: number;
  previewWidth: number;
  /** The files were asked for although they had made way. */
  asked: boolean;
}

/** The files, the text and the PDF fit beside each other. */
export const roomy = (width: number, treeWidth: number): boolean => width === 0 || width - treeWidth >= MIN_TEXT + MIN_PDF;

/** The layout for `width` (0: not measured yet, so everything as chosen). */
export function roomFor(width: number, { treeOpen, treeWidth, previewWidth, asked }: Wanted): Room {
  const files = treeOpen && (asked || roomy(width, treeWidth));
  if (width === 0) return { files, turns: false, previewWidth };
  const rest = width - (files ? treeWidth : 0);
  return { files, turns: rest < MIN_TEXT + MIN_PDF, previewWidth: Math.max(MIN_PDF, Math.min(previewWidth, rest - MIN_TEXT)) };
}
