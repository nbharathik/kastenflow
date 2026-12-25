// Puts the marks of a page that was read on sheets of paper.

import type { Box, Paint, PdfDocument, PdfPage } from "@kasten-slides/react/export-kit";

import { place, placed, slices, type Flow, type Piece } from "./flow";
import type { Mark } from "./marks";
import type { Pace } from "./pause";
import type { Place } from "./read";
import type { PaperSize } from "./sheet";

/** Points to a CSS pixel. */
export const POINT = 0.75;

export interface Link {
  page: PdfPage;
  box: Box;
  href: string;
  mark: Mark;
}

interface Put {
  n: number;
  mark: Mark;
  dy: number;
  piece: Piece<Mark> | null;
  paint(page: PdfPage): void;
}

export interface Printed {
  links: Link[];
  /** The page a place came to stand on, and how far down. */
  where(at: Place): { page: PdfPage; y: number };
}

/** Paints `flow` on new sheets of `pdf`. Everything it shows has to be in the file already. `foot` writes a sheet's number. */
export async function print(pdf: PdfDocument, flow: Flow<Mark>, size: PaperSize, ground: Paint, pace: Pace, foot: (page: PdfPage, n: number) => void): Promise<Printed> {
  const height = size.textHeight;
  const { end, repeats } = place(flow, height);
  const count = Math.max(1, Math.ceil((end - 0.02) / height));
  const grounds: Put[][] = Array.from({ length: count }, () => []);
  const marks: Put[][] = Array.from({ length: count }, () => []);
  const sheetOf = (y: number) => Math.min(count - 1, Math.max(0, Math.floor((y + 0.01) / height)));

  const putPiece = (piece: Piece<Mark>, y: number, again: boolean): void => {
    const sheet = sheetOf(y);
    // From the strip to the sheet; one that was made smaller is moved after that.
    const dy = y - sheet * height - piece.top;
    for (const mark of piece.items) marks[sheet]!.push({ n: mark.n, mark: again ? { ...mark, tag: null } : mark, dy, piece, paint: (page) => mark.draw?.(page, piece.scale === 1 ? dy : -piece.top) });
  };
  const putFrames = (of: Flow<Mark>): void => {
    for (const frame of of.frames)
      for (const slice of slices(of, frame, height)) grounds[Math.min(slice.sheet, count - 1)]?.push({ n: frame.item.n, mark: frame.item, dy: 0, piece: null, paint: (page) => frame.item.frame?.(page, { ...slice, dy: -slice.sheet * height }) });
  };
  const spread = (of: Flow<Mark>): void => {
    putFrames(of);
    for (const piece of of.pieces) {
      if (piece.parts) piece.parts.forEach(spread);
      else putPiece(piece, piece.y, false);
    }
  };
  spread(flow);
  for (const { head, y } of repeats) {
    putPiece(head, y, true);
    const holder = flowOf(flow, head);
    const sheet = sheetOf(y);
    for (const frame of holder?.frames ?? []) {
      if (frame.top < head.top - 0.6 || frame.bottom > head.bottom + 0.6) continue;
      const dy = y - sheet * height - head.top;
      grounds[sheet]!.push({ n: frame.item.n, mark: frame.item, dy, piece: null, paint: (page) => frame.item.frame?.(page, { sheet, top: frame.top, bottom: frame.bottom, first: true, last: true, dy }) });
    }
  }

  const links: Link[] = [];
  const pages: PdfPage[] = [];
  for (let sheet = 0; sheet < count; sheet++) {
    await pace.step();
    const page = pdf.addPage(size.width * POINT, size.height * POINT, POINT);
    pages.push(page);
    if (ground.slice(0, 3).some((v) => v < 1)) page.tagged(null, () => page.box({ x: 0, y: 0, w: size.width, h: size.height }, ground));
    page.within(`1 0 0 1 ${size.margin.toFixed(3)} ${size.margin.toFixed(3)} cm`, () => {
      const under = grounds[sheet]!.sort((a, b) => a.n - b.n);
      if (under.length > 0) page.tagged(null, () => under.forEach((put) => put.paint(page)));
      const all = marks[sheet]!.sort((a, b) => a.n - b.n);
      for (let i = 0; i < all.length; ) {
        const { tag } = all[i]!.mark;
        let next = i + 1;
        while (next < all.length && all[next]!.mark.tag === tag) next++;
        const group = all.slice(i, next);
        for (const put of group) {
          const { link } = put.mark;
          if (link) links.push({ page, href: link.href, mark: put.mark, box: moved(link.box, put, size.margin) });
        }
        if (group.some((put) => put.mark.draw)) page.tagged(tag, () => group.forEach((put) => whole(page, put)));
        i = next;
      }
    });
    // One sheet alone has no number, so the first waits for a second.
    if (pdf.pages.length === 2) foot(pdf.pages[0]!, 1);
    if (pdf.pages.length < 2) continue;
    foot(page, pdf.pages.length);
    await pdf.flush();
  }
  return {
    links,
    where: (at) => {
      // The flow a place is in was cut with the rest of the page.
      const y = placed(at.flow, at.y);
      const sheet = sheetOf(y);
      return { page: pages[sheet]!, y: Math.max(0, y - sheet * height + size.margin - 10) };
    },
  };
}

/** Paints one mark, smaller where its piece had to be. */
function whole(page: PdfPage, { piece, dy, paint }: Put): void {
  if (!piece || piece.scale === 1) return paint(page);
  page.within(`${piece.scale.toFixed(5)} 0 0 ${piece.scale.toFixed(5)} 0 ${(dy + piece.top).toFixed(3)} cm`, () => paint(page));
}

function moved(box: Box, { piece, dy }: Put, margin: number): Box {
  const by = piece?.scale ?? 1;
  const top = piece?.top ?? 0;
  return { x: box.x * by + margin, y: (box.y - top) * by + top + dy + margin, w: box.w * by, h: box.h * by };
}

function flowOf(flow: Flow<Mark>, piece: Piece<Mark>): Flow<Mark> | null {
  if (flow.pieces.includes(piece)) return flow;
  for (const one of flow.pieces) for (const part of one.parts ?? []) {
    const found = flowOf(part, piece);
    if (found) return found;
  }
  return null;
}
