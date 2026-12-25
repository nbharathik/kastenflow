// One page of the reader: its picture (a canvas as sharp as the screen), the
// source's highlights and what find found over it, pdf.js's text layer on
// top, whose transparent text is what a selection selects, and the PDF's own
// links. A page is here only while it is near the view, so a long PDF keeps
// a few pages in memory, not all of them. While a page is zoomed, the
// picture it has is stretched until the sharp one is drawn.

import type { PageViewport, PDFDocumentProxy, PDFPageProxy, TextLayer } from "pdfjs-dist";
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

import type { Highlight, PdfRect } from "../../../lib/vault/types";
import { colorOf } from "../colors";
import { viewBox, type Transform } from "../pdf/geometry";
import { linksOf, type PdfLink } from "../pdf/links";
import { pdfjs } from "../pdf/load";
import { densityOf, draw, keepPicture, takePicture } from "./draw-queue";
import type { PageSize } from "./page-layout";
import { steadySelection } from "./text-selecting";

interface Props {
  doc: PDFDocumentProxy;
  number: number;
  scale: number;
  /** Its size in points as far as it is known. */
  size: PageSize;
  /** Its top in the sheet. */
  top: number;
  highlights: readonly Highlight[];
  flashing: string | null;
  /** The highlight whose popup is open, or that the keys are on. */
  current: string | null;
  /** What find found on this page: the boxes of each match. */
  found: readonly (readonly PdfRect[])[] | null;
  /** The match find is at. */
  at: number | null;
  /** How far a page is from the one being read; the same function on every draw. */
  far(page: number): number;
  onPage(number: number, page: PDFPageProxy): void;
  /** A link to another place in the PDF was followed. */
  onDest(dest: unknown): void;
}

/** After a zoom step the sharp picture waits this long, since the next step may follow. */
const SETTLE_MS = 120;

const NO_LINKS: readonly PdfLink[] = [];

function usePicture(doc: PDFDocumentProxy, number: number, page: PDFPageProxy | null, viewport: PageViewport | null, far: (page: number) => number) {
  const host = useRef<HTMLDivElement>(null);
  const shown = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  useEffect(() => {
    const place = host.current;
    if (!page || !viewport || !place) return;
    const density = densityOf(viewport.width, viewport.height, window.devicePixelRatio || 1);
    const [width, height] = [Math.max(1, Math.floor(viewport.width * density)), Math.max(1, Math.floor(viewport.height * density))];
    const key = `${number}@${width}x${height}`;
    if (shown.current?.key === key) return;
    const put = (canvas: HTMLCanvasElement) => {
      const old = shown.current;
      shown.current = { key, canvas };
      place.replaceChildren(canvas);
      if (old) old.canvas.width = old.canvas.height = 0;
    };
    const kept = takePicture(doc, key);
    if (kept) return put(kept);
    let stop: (() => void) | null = null;
    const timer = setTimeout(
      () => {
        const canvas = document.createElement("canvas");
        canvas.className = "kasten-pdf-canvas";
        canvas.width = width;
        canvas.height = height;
        const drawn = () => {
          stop = null;
          put(canvas);
        };
        stop = draw(() => page.render({ canvas, viewport, transform: density === 1 ? undefined : [density, 0, 0, density, 0, 0] }), () => far(number), drawn);
      },
      shown.current ? SETTLE_MS : 0,
    );
    return () => {
      clearTimeout(timer);
      stop?.();
    };
  }, [doc, number, page, viewport, far]);
  // A page that leaves the view hands its picture on, and lets go of what pdf.js keeps for drawing it.
  useEffect(() => {
    const place = host.current;
    return () => {
      if (shown.current) keepPicture(doc, shown.current.key, shown.current.canvas);
      shown.current = null;
      place?.replaceChildren();
      page?.cleanup();
    };
  }, [doc, page]);
  return host;
}

/** The words over the picture. They are laid out once and grow with the zoom, so what is selected stays selected. */
function useWords(page: PDFPageProxy | null, viewport: PageViewport | null) {
  const host = useRef<HTMLDivElement>(null);
  const now = useRef(viewport);
  now.current = viewport;
  const made = useRef<TextLayer | null>(null);
  useEffect(() => {
    const layer = host.current;
    if (!page || !layer) return;
    let live = true;
    let steady: (() => void) | null = null;
    void pdfjs()
      .then((lib) => {
        if (!live || !now.current) return;
        layer.replaceChildren();
        const words = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: layer, viewport: now.current });
        made.current = words;
        return words.render().then(() => {
          if (live) steady = steadySelection(layer);
        });
      })
      // The words are for selecting; without them the page is still readable.
      .catch(() => {});
    return () => {
      live = false;
      steady?.();
      made.current?.cancel();
      made.current = null;
      layer.replaceChildren();
    };
  }, [page]);
  useEffect(() => {
    if (viewport) made.current?.update?.({ viewport });
  }, [viewport]);
  return host;
}

function Links({ page, transform, onDest }: { page: PDFPageProxy | null; transform: Transform; onDest(dest: unknown): void }) {
  const [links, setLinks] = useState<readonly PdfLink[]>(NO_LINKS);
  useEffect(() => {
    if (!page) return;
    let live = true;
    void linksOf(page).then((found) => live && found.length > 0 && setLinks(found));
    return () => {
      live = false;
    };
  }, [page]);
  return links.map((link, i) => {
    const box = viewBox(transform, link.rect);
    const style = { left: box.left, top: box.top, width: box.width, height: box.height };
    // A web address opens as Settings says: the window follows every link so (shell/web-links.ts).
    if ("url" in link) return <a key={i} className="kasten-pdf-link" style={style} href={link.url} target="_blank" rel="noreferrer" title={link.url} aria-label={link.url} tabIndex={-1} />;
    return <button key={i} type="button" className="kasten-pdf-link" style={style} title="Go there" aria-label="Go to this place in the PDF" tabIndex={-1} onClick={() => onDest(link.dest)} />;
  });
}

export const PdfPage = memo(function PdfPage({ doc, number, scale, size, top, highlights, flashing, current, found, at, far, onPage, onDest }: Props) {
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  useEffect(() => {
    let live = true;
    doc.getPage(number).then(
      (read) => {
        if (!live) return;
        onPage(number, read);
        setPage(read);
      },
      // It stays an empty page with its number on it.
      () => {},
    );
    return () => {
      live = false;
    };
  }, [doc, number, onPage]);

  const viewport = useMemo(() => page?.getViewport({ scale }) ?? null, [page, scale]);
  const transform: Transform = viewport ? (viewport.transform as unknown as Transform) : [scale, 0, 0, -scale, 0, size.height * scale];
  const picture = usePicture(doc, number, page, viewport, far);
  const words = useWords(page, viewport);

  const [width, height] = [size.width * scale, size.height * scale];
  const style = { top, width, height, marginLeft: -width / 2, "--scale-factor": scale, "--total-scale-factor": scale, "--user-unit": 1 } as CSSProperties;
  return (
    <div className="kasten-pdf-page" data-page={number} style={style} aria-label={`Page ${number}`} role="region">
      <span className="kasten-pdf-page-number" aria-hidden="true">
        {number}
      </span>
      <div ref={picture} className="kasten-pdf-picture" aria-hidden="true" />
      <div className="kasten-pdf-marks" aria-hidden="true">
        {highlights.flatMap((h) =>
          h.rects.map((rect, i) => {
            const box = viewBox(transform, rect);
            const state = `${flashing === h.id || (h.group && flashing === h.group) ? " is-flashing" : ""}${current === h.id ? " is-current" : ""}`;
            return <div key={`${h.id}-${i}`} className={`kasten-pdf-mark is-${colorOf(h.color)}${state}`} data-highlight={h.id} style={{ left: box.left, top: box.top, width: box.width, height: box.height }} />;
          }),
        )}
        {found?.flatMap((boxes, n) =>
          boxes.map((rect, i) => {
            const box = viewBox(transform, rect);
            return <div key={`found-${n}-${i}`} className={`kasten-pdf-found${n === at ? " is-at" : ""}`} style={{ left: box.left, top: box.top, width: box.width, height: box.height }} />;
          }),
        )}
      </div>
      <div ref={words} className="textLayer kasten-pdf-text" />
      <Links page={page} transform={transform} onDest={onDest} />
    </div>
  );
});
