// Which pages are drawn, where they are, and where the view stands among
// them. The point at the top of the view stays where it is whatever changes
// the pages' places: a zoom, a resized pane, the list beside them hidden, or
// a page above that turns out to have another size than was thought.

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";

import { atOnce } from "../../../lib/at-once";
import type { Transform } from "../pdf/geometry";
import type { PdfPlace } from "../pdf/links";
import { anchorAt, layoutOf, pageAt, topOf, type Anchor, type PageLayout, type PageSize } from "./page-layout";

/** Pixels beside the pages when they fit the width. */
export const GUTTER = 28;
/** Above the first page, as in reader.css. */
const MARGIN = 22;
/** Room left above a page that was gone to. */
const ABOVE = 12;
export const LEAST_ZOOM = 0.25;
export const MOST_ZOOM = 5;

/** A number, or fitted to the pane: its width, or a whole page of it. */
export type Zoom = number | "width" | "page";

export interface Shown {
  /** The first and the last page that are drawn. */
  from: number;
  to: number;
  /** The page being read. */
  current: number;
}

const held = (scale: number, least = LEAST_ZOOM, most = MOST_ZOOM) => Math.round(Math.min(Math.max(scale, least), most) * 1000) / 1000;

function scaleFor(zoom: Zoom, first: PageSize | null, pane: PageSize): number {
  if (typeof zoom === "number") return zoom;
  if (!first || !pane.width) return 1;
  const wide = (pane.width - 2 * GUTTER) / first.width;
  return held(zoom === "width" ? wide : Math.min(wide, (pane.height - 2 * ABOVE) / first.height), 0.3, 3);
}

/** The room every page is to fit into, when the zoom is fitted to the pane; the page it is reckoned from always does. */
function roomFor(zoom: Zoom, first: PageSize | null, pane: PageSize, scale: number): PageSize {
  if (typeof zoom === "number" || !first || !pane.width) return { width: Infinity, height: Infinity };
  return {
    width: Math.max(pane.width - 2 * GUTTER, first.width * scale),
    height: zoom === "page" ? Math.max(pane.height - 2 * ABOVE, first.height * scale) : Infinity,
  };
}

interface Options {
  doc: PDFDocumentProxy | null;
  first: PageSize | null;
  scroller: RefObject<HTMLDivElement | null>;
  sheet: RefObject<HTMLDivElement | null>;
}

export interface Pages {
  zoom: Zoom;
  scale: number;
  layout: PageLayout | null;
  shown: Shown;
  onScroll(): void;
  /** Another zoom; the point under the pointer stays under it, or else the one at the top of the view. */
  setZoom(zoom: Zoom, at?: { x: number; y: number }): void;
  /** Goes to a page, or a height on it in the PDF's points, `under` pixels below the top of the view. */
  go(place: PdfPlace, under?: number): void;
  /** Where the view stands now: the page being read, and how far down it the view starts. */
  place(): { page: number; down: number };
  goBackTo(place: { page: number; down: number }): void;
  /** A page that was read tells its size and how its points lie. */
  onPage(number: number, page: PDFPageProxy): void;
  /** From a page's points to its pixels. */
  transformOf(page: number): Transform;
}

export function usePages({ doc, first, scroller, sheet }: Options): Pages {
  const [pane, setPane] = useState<PageSize>({ width: 0, height: 0 });
  const [zoom, setZoomState] = useState<Zoom>("width");
  const [shown, setShown] = useState<Shown>({ from: 1, to: 2, current: 1 });
  const known = useRef<{ doc: PDFDocumentProxy | null; sizes: Map<number, PageSize>; pages: Map<number, PDFPageProxy> }>({ doc: null, sizes: new Map(), pages: new Map() });
  if (known.current.doc !== doc) known.current = { doc, sizes: new Map(), pages: new Map() };
  const [read, setRead] = useState(0);
  const scale = scaleFor(zoom, first, pane);
  const { width: wide, height: high } = roomFor(zoom, first, pane, scale);
  const layout = useMemo(() => (doc && first ? layoutOf(doc.numPages, known.current.sizes, first, scale, { width: wide, height: high }) : null), [doc, first, scale, wide, high, read]);
  const latest = useRef(layout);
  const anchor = useRef<Anchor>({ page: 1, y: 0, under: MARGIN });
  const across = useRef<{ part: number; x: number } | null>(null);
  /** Where the view was put by the reader itself: the scroll that follows moves no anchor. */
  const put = useRef<number | null>(null);
  /** The scroll the anchor was last taken from. */
  const seen = useRef(0);

  const count = useCallback(() => {
    const root = scroller.current;
    const pages = latest.current;
    if (!root || !pages) return;
    const top = root.scrollTop - (sheet.current?.offsetTop ?? 0);
    const height = root.clientHeight;
    // Drawn before they come into view: more ahead than behind, as reading mostly goes on.
    const from = pageAt(pages, top - Math.max(height, 800));
    const to = pageAt(pages, top + height + Math.max(2 * height, 1600));
    const current = pageAt(pages, top + height * 0.3);
    setShown((was) => (was.from === from && was.to === to && was.current === current ? was : { from, to, current }));
  }, [scroller, sheet]);

  const scrollTo = useCallback(
    (top: number) => {
      const root = scroller.current;
      if (!root) return;
      const wanted = Math.max(0, top);
      root.scrollTo({ top: wanted });
      put.current = seen.current = root.scrollTop;
      count();
    },
    [scroller, count],
  );

  const onScroll = () => {
    const root = scroller.current;
    const pages = latest.current;
    if (!root || !pages) return;
    seen.current = root.scrollTop;
    if (put.current === null || Math.abs(root.scrollTop - put.current) > 1) {
      put.current = null;
      anchor.current = anchorAt(pages, root.scrollTop - (sheet.current?.offsetTop ?? 0));
    }
    count();
  };

  // The pane's size; nothing while it is hidden, which has none.
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const measure = () => {
      const { clientWidth: width, clientHeight: height } = root;
      if (width > 0) setPane((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(atOnce(measure));
    observer.observe(root);
    return () => observer.disconnect();
  }, [scroller, doc]);

  // The pages have other places now: what was at the top is put back there before anything is drawn.
  useLayoutEffect(() => {
    const before = latest.current;
    latest.current = layout;
    const root = scroller.current;
    if (!layout || !root) return;
    if (before && before !== layout) {
      // A scroll just made, whose event is still to come. One up to the very end may be the browser's own, as the pages got shorter.
      const now = root.scrollTop;
      const cut = now < seen.current && now >= root.scrollHeight - root.clientHeight - 1;
      if (!across.current && Math.abs(now - seen.current) > 1 && !cut) anchor.current = anchorAt(before, now - (sheet.current?.offsetTop ?? 0));
      root.scrollTop = Math.max(0, (sheet.current?.offsetTop ?? 0) + topOf(layout, anchor.current));
      put.current = seen.current = root.scrollTop;
      if (across.current) root.scrollLeft = across.current.part * layout.scale - across.current.x;
      across.current = null;
      // From here on it is the top of the view that stays, not the point that was zoomed at.
      if (anchor.current.under !== 0) anchor.current = anchorAt(layout, root.scrollTop - (sheet.current?.offsetTop ?? 0));
    }
    count();
  }, [layout, pane, count, scroller, sheet]);

  const onPage = useCallback((number: number, page: PDFPageProxy) => {
    const { pages, sizes } = known.current;
    if (pages.get(number) === page) return;
    pages.set(number, page);
    const { width, height } = page.getViewport({ scale: 1 });
    const was = sizes.get(number) ?? latest.current?.sizes[number - 1];
    sizes.set(number, { width, height });
    if (!was || was.width !== width || was.height !== height) setRead((n) => n + 1);
  }, []);

  // The sizes of all other pages, read a few at a time while nothing else is asked for, so the scroll bar tells the truth.
  useEffect(() => {
    if (!doc || !first) return;
    let live = true;
    const rest = async () => {
      const { sizes } = known.current;
      let other = false;
      for (let n = 1; n <= doc.numPages && live; n++) {
        if (!sizes.has(n)) {
          const { width, height } = (await doc.getPage(n)).getViewport({ scale: 1 });
          if (!sizes.has(n)) sizes.set(n, { width, height });
          other ||= width !== first.width || height !== first.height;
        }
        if (n % 25 === 0) await new Promise((next) => setTimeout(next, 30));
      }
      if (live && other) setRead((n) => n + 1);
    };
    // A page that cannot be read keeps the usual size.
    const timer = setTimeout(() => void rest().catch(() => {}), 600);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [doc, first]);

  const transformOf = useCallback(
    (number: number): Transform => {
      const own = layout?.scales[number - 1] ?? scale;
      const page = known.current.pages.get(number);
      if (page) return page.getViewport({ scale: own }).transform as unknown as Transform;
      const size = layout?.sizes[number - 1] ?? first;
      return [own, 0, 0, -own, 0, (size?.height ?? 0) * own];
    },
    [layout, scale, first],
  );

  const go = useCallback(
    ({ page, y }: PdfPlace, under = ABOVE) => {
      const pages = latest.current;
      if (!pages || !doc) return;
      const number = Math.min(Math.max(1, Math.round(page)), doc.numPages);
      const to = () => {
        const now = latest.current!;
        let down = 0;
        if (y !== undefined) {
          // By this layout: a page just read may have another scale than when this was asked for.
          const own = now.scales[number - 1]!;
          const t = known.current.pages.get(number)?.getViewport({ scale: own }).transform ?? transformOf(number);
          down = Math.min(Math.max(0, t[3]! * y + t[5]!), now.sizes[number - 1]!.height * own);
        }
        anchor.current = { page: number, y: down / now.scales[number - 1]!, under };
        scrollTo((sheet.current?.offsetTop ?? 0) + topOf(now, anchor.current));
      };
      to();
      if (y === undefined || known.current.pages.has(number)) return;
      // How its points lie is known once it is read (a page may be turned, or cut): then the place is put right, unless the view moved on.
      const here = put.current;
      void doc.getPage(number).then(
        (found) => {
          onPage(number, found);
          if (put.current === here) to();
        },
        // A page that cannot be read is still gone to.
        () => {},
      );
    },
    [doc, transformOf, scrollTo, onPage, sheet],
  );

  const setZoom = useCallback(
    (next: Zoom, at?: { x: number; y: number }) => {
      const root = scroller.current;
      const pages = latest.current;
      if (root && pages) {
        const box = root.getBoundingClientRect();
        if (at) anchor.current = anchorAt(pages, root.scrollTop - (sheet.current?.offsetTop ?? 0), at.y - box.top);
        const x = at ? at.x - box.left : root.clientWidth / 2;
        // The sheet is as wide as the pane at least, with its pages in the middle.
        const left = Math.max(0, (root.clientWidth - 2 * GUTTER - pages.width) / 2) + GUTTER;
        across.current = { part: (root.scrollLeft + x - left) / pages.scale, x: x - GUTTER };
      }
      setZoomState(typeof next === "number" ? held(next) : next);
    },
    [scroller, sheet],
  );

  const place = useCallback(() => {
    const root = scroller.current;
    const pages = latest.current;
    if (!root || !pages) return { page: 1, down: 0 };
    const top = (put.current ?? root.scrollTop) - (sheet.current?.offsetTop ?? 0);
    const page = pageAt(pages, top + root.clientHeight * 0.3);
    const down = (top - pages.tops[page - 1]!) / (pages.sizes[page - 1]!.height * pages.scales[page - 1]!);
    return { page, down: Math.min(Math.max(-1, down), 1) };
  }, [scroller, sheet]);

  const goBackTo = useCallback(
    ({ page, down }: { page: number; down: number }) => {
      const pages = latest.current;
      if (!pages) return;
      const number = Math.min(page, pages.tops.length);
      anchor.current = { page: number, y: down * pages.sizes[number - 1]!.height, under: down === 0 ? ABOVE : 0 };
      scrollTo((sheet.current?.offsetTop ?? 0) + topOf(pages, anchor.current));
    },
    [scrollTo, sheet],
  );

  return { zoom, scale, layout, shown, onScroll, setZoom, go, place, goBackTo, onPage, transformOf };
}
