// Beside the pages, at their left: all of them small, with a dot of its
// colour where something is highlighted, or the PDF's own chapters.

import type { PDFDocumentProxy } from "pdfjs-dist";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import type { Highlight } from "../../../lib/vault/types";
import { Row } from "../../../ui/Row";
import { RowList } from "../../../ui/RowList";
import { RowWindow } from "../../../ui/RowWindow";
import { Segmented } from "../../../ui/Segmented";
import { SideEdge } from "../../../ui/SideEdge";
import { useListKeys } from "../../../ui/useListKeys";
import { colorOf } from "../colors";
import { densityOf, draw } from "./draw-queue";
import { layoutOf, pageAt, type PageLayout, type PageSize } from "./page-layout";
import type { OutlineItem } from "./pdf-text";

const THUMB = 104;
/** Beside a small page, both sides together. */
const AROUND = 71;
/** Drawn after every page that is read itself. */
const LATER = 1000;

interface Props {
  doc: PDFDocumentProxy;
  first: PageSize;
  /** The reader's own layout, for the sizes known so far. */
  layout: PageLayout;
  current: number;
  outline: readonly OutlineItem[];
  highlights: readonly Highlight[];
  onGo(page: number): void;
}

const Thumb = memo(function Thumb({ doc, number, top, width, height, current, colors, onGo }: { doc: PDFDocumentProxy; number: number; top: number; width: number; height: number; current: boolean; colors: string; onGo(page: number): void }) {
  const host = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const place = host.current;
    if (!place) return;
    let live = true;
    let stop: (() => void) | null = null;
    // Rushing past draws nothing.
    const timer = setTimeout(() => {
      void doc.getPage(number).then(
        (page) => {
          if (!live) return;
          const viewport = page.getViewport({ scale: width / page.getViewport({ scale: 1 }).width });
          const density = densityOf(viewport.width, viewport.height, window.devicePixelRatio || 1);
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(viewport.width * density);
          canvas.height = Math.floor(viewport.height * density);
          stop = draw(
            () => page.render({ canvas, viewport, transform: [density, 0, 0, density, 0, 0] }),
            () => LATER + number,
            () => place.replaceChildren(canvas),
          );
        },
        // Its number still stands under it.
        () => {},
      );
    }, 120);
    return () => {
      live = false;
      clearTimeout(timer);
      stop?.();
    };
  }, [doc, number, width]);
  return (
    <div id={`pdf-thumb-${number}`} role="option" aria-selected={current} aria-label={`Page ${number}${colors ? ", highlighted" : ""}`} className="kasten-reader-thumb" style={{ top, height }} onClick={() => onGo(number)}>
      <span ref={host} className="kasten-reader-thumb-picture" style={{ width, height }} />
      <span className="kasten-reader-thumb-foot">
        {number}
        {colors && colors.split(" ").map((color) => <i key={color} className={`is-${color}`} />)}
      </span>
    </div>
  );
});

function Pages({ doc, first, layout, current, highlights, onGo }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState(THUMB);
  const small = useMemo(() => layoutOf(doc.numPages, new Map(layout.sizes.map((size, i) => [i + 1, size])), first, thumb / first.width), [doc, first, layout.sizes, thumb]);
  const [seen, setSeen] = useState({ from: 1, to: Math.min(12, doc.numPages) });
  const look = () => {
    const root = scroller.current;
    if (!root) return;
    const next = { from: pageAt(small, root.scrollTop - 300), to: pageAt(small, root.scrollTop + root.clientHeight + 300) };
    setSeen((was) => (was.from === next.from && was.to === next.to ? was : next));
  };
  // As wide as the column was made.
  useEffect(() => {
    const root = scroller.current!;
    const watch = new ResizeObserver(() => root.offsetWidth > AROUND && setThumb(root.offsetWidth - AROUND));
    watch.observe(root);
    return () => watch.disconnect();
  }, []);
  // The page being read stays in view here too.
  useLayoutEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const top = small.tops[current - 1]!;
    const height = small.sizes[current - 1]!.height * small.scale + 24;
    if (top < root.scrollTop) root.scrollTop = top - 8;
    else if (top + height > root.scrollTop + root.clientHeight) root.scrollTop = top + height - root.clientHeight + 8;
    look();
  }, [current, small]);
  const colors = useMemo(() => {
    const by = new Map<number, Set<string>>();
    for (const h of highlights) by.set(h.page, (by.get(h.page) ?? new Set()).add(colorOf(h.color)));
    return new Map([...by].map(([page, set]) => [page, [...set].sort().join(" ")]));
  }, [highlights]);
  const onKeyDown = (event: KeyboardEvent) => {
    const to = { ArrowDown: current + 1, ArrowUp: current - 1, PageDown: current + 5, PageUp: current - 5, Home: 1, End: doc.numPages }[event.key];
    if (to === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    onGo(Math.min(Math.max(1, to), doc.numPages));
  };
  return (
    <div ref={scroller} className="kasten-reader-strip" role="listbox" aria-label="Pages" tabIndex={0} aria-activedescendant={`pdf-thumb-${current}`} onScroll={look} onKeyDown={onKeyDown}>
      <div style={{ height: small.height + 24 }}>
        {Array.from({ length: seen.to - seen.from + 1 }, (_, i) => seen.from + i).map((n) => {
          const size = small.sizes[n - 1]!;
          return <Thumb key={n} doc={doc} number={n} top={small.tops[n - 1]!} width={size.width * small.scale} height={size.height * small.scale} current={n === current} colors={colors.get(n) ?? ""} onGo={onGo} />;
        })}
      </div>
    </div>
  );
}

const Chapter = memo(function Chapter({ id, item, here }: { id: string; item: OutlineItem; here: boolean }) {
  return <Row id={id} title={item.title} className={here ? "is-here" : ""} style={{ paddingLeft: 8 + item.depth * 12 }} facts={<span key="page">{item.page}</span>} />;
});

function Chapters({ outline, current, onGo }: Pick<Props, "outline" | "current" | "onGo">) {
  const rows = useMemo(() => outline.map((_, i) => String(i)), [outline]);
  const keys = useListKeys({ rows, onOpen: (id) => onGo(outline[Number(id)]!.page), textOf: (id) => outline[Number(id)]!.title });
  // The last chapter that starts on or before the page being read.
  const here = outline.reduce((last, item, i) => (item.page <= current ? i : last), -1);
  return (
    <div className="kasten-reader-chapters">
      <RowList label="Chapters" keys={keys} size="nav">
        <RowWindow ids={rows} height={28}>
          {(id) => <Chapter key={id} id={id} item={outline[Number(id)]!} here={Number(id) === here} />}
        </RowWindow>
      </RowList>
    </div>
  );
}

export function ReaderContents(props: Props) {
  const { outline } = props;
  const [tab, setTab] = useState<"chapters" | "pages">("chapters");
  const pages = outline.length === 0 || tab === "pages";
  return (
    <nav className="kasten-reader-contents" aria-label="Contents of this PDF">
      {outline.length > 0 && (
        <Segmented
          label="Contents"
          value={tab}
          choices={[
            { value: "chapters", label: "Chapters" },
            { value: "pages", label: "Pages" },
          ]}
          onChange={setTab}
        />
      )}
      {pages ? <Pages {...props} /> : <Chapters {...props} />}
      <SideEdge of={pages ? "pdf-pages" : "pdf-chapters"} label="Resize the contents" edge="right" min={pages ? 128 : 200} max={pages ? 420 : 560} rest={320} />
    </nav>
  );
}
