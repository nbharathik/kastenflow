// The reader for a PDF in sources/: its pages in one scroll, fitted to the
// pane or zoomed, with the point being read kept in place. Text selected on
// the pages becomes a highlight in one of five colours, with a comment if
// wanted; a highlight clicked opens its popup. Beside the pages are the
// highlights and, when asked for, the contents. A link back (showSpot) goes
// to the highlight and flashes it. A PDF opens where it was left. What it does
// by keys is in use-reader-keys.ts.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from "react";

import { atOnce } from "../../../lib/at-once";
import { inFocusedPane } from "../../../lib/keys";
import { say } from "../../../lib/say";
import type { Highlight, PdfRect } from "../../../lib/vault/types";
import type { MenuEntry } from "../../../shell/menu-types";
import { Icon } from "../../../ui/Icon";
import type { PaneAction } from "../../../ui/PaneBar";
import { useDelayed } from "../../../ui/useDelayed";
import { ViewFrame } from "../../../ui/ViewFrame";
import { useWorkspace } from "../../workspace/store";
import { useSpotRequests, type Spot } from "../highlight-request";
import { pdfMenuItems } from "../highlights/PdfMenu";
import { hits, viewBox } from "../pdf/geometry";
import { placeOf } from "../pdf/links";
import { readWords } from "../pdf/words";
import { firstParts, partsOf, rootOf, useSources, useSourceTitle } from "../store";
import { AskAboutPages } from "./AskAboutPages";
import { HighlightList } from "./HighlightList";
import { HighlightPop } from "./HighlightPop";
import { MarksOffer } from "./MarksOffer";
import { PasswordForm } from "./PasswordForm";
import { PdfPage } from "./PdfPage";
import { ReaderBar } from "./ReaderBar";
import { ReaderContents } from "./ReaderContents";
import { SelectionBar } from "./SelectionBar";
import { ClipTool } from "./clip/ClipTool";
import { PdfFind, type FindShown } from "./find/PdfFind";
import { PAPERS, usePaper } from "./paper";
import { readingOrder, useBegins } from "./reading-order";
import { keepPlace, lastPlace } from "./reading-place";
import { rereadHighlights } from "./reread";
import { useDocument } from "./use-document";
import { useJumps } from "./use-jumps";
import { usePages } from "./use-pages";
import { usePassage } from "./use-passage";
import { useReaderKeys } from "./use-reader-keys";
import { zoomStep } from "./zoom";

import "../colors.css";
import "./reader.css";

const NONE: Highlight[] = [];
const FLASH_MS = 1800;
/** Pixels from which a press that moved was meant to select. */
const DRAGGED = 24;
/** A pane that gets narrower than this puts the list beside the pages away, and brings it back when it is wide again. */
const NARROW = 720;

interface Opened {
  id: string;
  anchor: { left: number; top: number; width: number; height: number };
}

export default function PdfReader({ path }: { path: string }) {
  const client = useWorkspace((s) => s.client);
  const { doc, first, outline, edition, problem, asking, fresh, take } = useDocument(client, path);
  const frame = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const pages = usePages({ doc, first, scroller, sheet });
  const { zoom, scale, layout, shown, setZoom, go, place, goBackTo, onPage, transformOf } = pages;
  const jumps = useJumps(path, place, goBackTo);
  const words = usePassage({ doc, path, sheet, scroller, transformOf });
  const { drop } = words;

  const highlights = useSources((s) => s.highlights[path]) ?? NONE;
  const loaded = useSources((s) => s.highlights[path] !== undefined);
  const unread = useSources((s) => s.problems[path]);
  const info = useSources((s) => s.list?.find((x) => x.path === path));
  const title = useSourceTitle(path);
  const paper = usePaper((s) => s.paper);

  const [opened, setOpened] = useState<Opened | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  /** The highlight the keys are on. */
  const [marked, setMarked] = useState<string | null>(null);
  const [listOpen, setListOpen] = useState(true);
  const roomy = useRef(true);
  const [contents, setContents] = useState(false);
  const [finding, setFinding] = useState(false);
  const [found, setFound] = useState<FindShown | null>(null);
  // The clip tool (clip/): a box drawn over a figure is kept in the gallery.
  const [clipping, setClipping] = useState(false);
  const findAgain = useRef<(() => void) | null>(null);
  const latest = useRef(highlights);
  latest.current = highlights;
  // The file changed on disk: the new one is shown once nothing half-made stands on the old one (a comment being typed, a box drawn).
  const busy = words.passage !== null || clipping;
  useEffect(() => {
    if (!fresh || busy) return;
    take();
    useWorkspace.getState().toast("This PDF changed on disk. You are reading it as it is now.");
  }, [fresh, busy, take]);
  const byPage = useMemo(() => {
    const by = new Map<number, Highlight[]>();
    for (const h of highlights) by.set(h.page, [...(by.get(h.page) ?? []), h]);
    return by;
  }, [highlights]);
  const begins = useBegins(doc, byPage);
  const reading = useRef(1);
  reading.current = shown.current;
  // The page being read is drawn first, and those after it before those above it.
  const far = useCallback((page: number) => (page >= reading.current ? page - reading.current : 2 * (reading.current - page)), []);
  const count = useMemo(() => firstParts(highlights).length, [highlights]);
  const opening = useDelayed(!doc && !problem && !asking);

  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const sized = () => {
      const now = el.clientWidth;
      // A tab being hidden has no width.
      if (now === 0) return;
      const was = roomy.current;
      roomy.current = now >= NARROW;
      if (was && !roomy.current) setListOpen(false);
      else if (!was && roomy.current) setListOpen(true);
    };
    sized();
    const watch = new ResizeObserver(atOnce(sized));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // The highlights are read each time the reader is shown: some may have been made elsewhere.
  useEffect(() => {
    if (!client) return;
    const sources = useSources.getState();
    void sources.load(path);
    if (!sources.list) void sources.loadList();
  }, [client, path]);

  // Words an older version saved wrongly are read again from where they stand.
  const reread = useRef<unknown>(null);
  useEffect(() => {
    if (!doc || !loaded || unread || reread.current === doc) return;
    reread.current = doc;
    // Another time: the words shown are those saved.
    rereadHighlights(doc, path).catch(() => {});
  }, [doc, loaded, unread, path]);

  // The pages have the focus as the PDF opens, so Space and the arrows read on.
  useEffect(() => {
    const root = scroller.current;
    // Nothing else has it: only the page's body, or the pane round the reader.
    if (doc && root && document.activeElement !== root && document.activeElement?.contains(root) && inFocusedPane(root)) root.focus({ preventScroll: true });
  }, [doc]);

  // Where it was left, unless a link asked for a spot; the place is kept only after that.
  const pending = useRef<Spot | null>(null);
  const restored = useRef<unknown>(null);
  const flashing = useRef<ReturnType<typeof setTimeout>>(undefined);

  const goToMark = useCallback(
    (h: Highlight) => {
      const top = h.rects[0]?.[3];
      go({ page: h.page, ...(top === undefined ? {} : { y: top }) }, top === undefined ? undefined : (scroller.current?.clientHeight ?? 0) * 0.3);
    },
    [go],
  );
  const again = useRef<Spot | null>(null);
  const showing = useRef(() => {});
  const show = useCallback(() => {
    const spot = pending.current;
    if (!spot || !doc || !layout || (spot.highlight && !loaded)) return;
    // One made elsewhere just now may not be in the list yet: it is read once more before it is given up.
    if (spot.highlight && again.current !== spot && !latest.current.some((x) => x.id === spot.highlight)) {
      again.current = spot;
      return void useSources.getState().load(path).then(() => showing.current());
    }
    pending.current = null;
    const h = spot.highlight ? latest.current.find((x) => x.id === spot.highlight) : undefined;
    if (!h) {
      go({ page: spot.page ?? 1 });
      const { toast } = useWorkspace.getState();
      if (spot.highlight && !unread) toast("That highlight is not in this PDF any more");
      else if ((spot.page ?? 1) > doc.numPages) toast(`This PDF has only ${doc.numPages} ${doc.numPages === 1 ? "page" : "pages"}`);
      return;
    }
    goToMark(h);
    const root = rootOf(h);
    setMarked(root);
    setFlash(root);
    clearTimeout(flashing.current);
    flashing.current = setTimeout(() => setFlash(null), FLASH_MS);
  }, [doc, layout, loaded, unread, path, go, goToMark]);
  useEffect(() => {
    showing.current = show;
  }, [show]);

  const placeRead = useRef<ReturnType<typeof place> | null>(null);
  const saving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const keep = useCallback(() => {
    clearTimeout(saving.current);
    saving.current = undefined;
    if (doc && placeRead.current) keepPlace(path, { ...placeRead.current, pages: doc.numPages });
  }, [doc, path]);
  useSpotRequests(path, (spot) => {
    // From one place in this PDF to another: there is a way back.
    if (restored.current === doc && doc) jumps.leave();
    pending.current = spot;
    show();
  });
  useEffect(() => {
    if (doc && layout && restored.current !== doc) {
      restored.current = doc;
      const last = lastPlace(path);
      if (last && last.page <= doc.numPages) goBackTo(last);
      placeRead.current = place();
      keep();
    }
    show();
  }, [doc, layout, path, show, goBackTo, place, keep]);
  useEffect(
    () => () => {
      if (saving.current !== undefined) keep();
    },
    [keep],
  );
  const onScroll = () => {
    pages.onScroll();
    if (restored.current !== doc || !doc) return;
    placeRead.current = place();
    clearTimeout(saving.current);
    saving.current = setTimeout(keep, 400);
  };

  const { leave } = jumps;
  const jump = useCallback(
    (page: number) => {
      leave();
      go({ page });
    },
    [leave, go],
  );
  const onDest = useCallback(
    (dest: unknown) => {
      if (!doc) return;
      void placeOf(doc, dest).then((to) => {
        if (!to) return useWorkspace.getState().toast("That place is not in this PDF");
        leave();
        go(to);
      });
    },
    [doc, leave, go],
  );

  const pageEl = (n: number) => sheet.current?.querySelector<HTMLElement>(`:scope > .kasten-pdf-page[data-page="${n}"]`) ?? null;
  const markAt = (x: number, y: number, target: Element | null) => {
    const el = target?.closest<HTMLElement>(".kasten-pdf-page");
    const list = el && byPage.get(Number(el.dataset.page));
    if (!el || !list) return null;
    const box = el.getBoundingClientRect();
    const t = transformOf(Number(el.dataset.page));
    const [px, py] = [x - box.left, y - box.top];
    const h = list.findLast((one) => hits(t, one.rects, px, py));
    const rect = h?.rects.find((one) => hits(t, [one], px, py));
    return h && rect ? { h, rect } : null;
  };
  const openMark = (h: Highlight, rect: PdfRect | undefined) => {
    const page = pageEl(h.page)?.getBoundingClientRect();
    if (!page || !rect) return;
    const box = viewBox(transformOf(h.page), rect);
    setMarked(rootOf(h));
    setOpened({ id: rootOf(h), anchor: { left: page.left + box.left, top: page.top + box.top, width: box.width, height: box.height } });
  };

  const pressed = useRef<{ x: number; y: number; page: number } | null>(null);
  /** A drag over a page that is only a picture selects nothing, and says why. */
  const sayNoText = (page: number) => {
    if (!doc) return;
    void readWords(doc, page).then(
      ({ text }) => !text && useWorkspace.getState().toast("This page has no text to select, as in a scan. “Clip a figure” in the bar keeps a part of it."),
      // A page that cannot be read shows that itself.
      () => {},
    );
  };
  /** After a pointer goes up: the selection as a draft highlight, or the highlight clicked. */
  const afterPointer = (x: number, y: number, target: Element | null) => {
    if (words.read()) return setOpened(null);
    const from = pressed.current;
    pressed.current = null;
    if (from && Math.hypot(x - from.x, y - from.y) > DRAGGED) sayNoText(from.page);
    if (target?.closest(".kasten-pdf-link")) return;
    const hit = markAt(x, y, target);
    if (hit) openMark(hit.h, hit.rect);
    else {
      setOpened(null);
      setMarked(null);
    }
  };
  const after = useRef(afterPointer);
  after.current = afterPointer;
  /** A selection may end outside the pages. */
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || clipping) return;
    const page = (event.target as Element).closest<HTMLElement>(".kasten-pdf-page");
    pressed.current = page ? { x: event.clientX, y: event.clientY, page: Number(page.dataset.page) } : null;
    const up = (end: globalThis.PointerEvent) => {
      if (!(end.target instanceof Node && scroller.current?.contains(end.target))) window.setTimeout(() => after.current(end.clientX, end.clientY, null), 0);
    };
    window.addEventListener("pointerup", up, { once: true });
  };
  // Over a highlight the pointer says that it can be clicked.
  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerType !== "touch") sheet.current?.classList.toggle("is-over-mark", event.buttons === 0 && markAt(event.clientX, event.clientY, event.target as Element) !== null);
  };

  // Ctrl and the wheel, or two fingers on a touchpad, zoom at the pointer.
  const zoomed = useRef({ scale, setZoom });
  zoomed.current = { scale, setZoom };
  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const by = Math.exp(-Math.max(-60, Math.min(60, event.deltaMode === 1 ? event.deltaY * 20 : event.deltaY)) * 0.004);
      const next = zoomed.current.scale * by;
      zoomed.current.setZoom(next, { x: event.clientX, y: event.clientY });
      // More wheel events may come before the next draw.
      zoomed.current.scale = next;
    };
    root.addEventListener("wheel", onWheel, { passive: false });
    return () => root.removeEventListener("wheel", onWheel);
  }, []);

  const toggleClip = () => {
    drop();
    setOpened(null);
    setClipping((on) => !on);
  };
  const toPages = useCallback(() => scroller.current?.focus({ preventScroll: true }), []);
  const openFind = () => {
    if (!doc) return;
    if (finding) findAgain.current?.();
    else setFinding(true);
  };
  const closeFind = () => {
    setFinding(false);
    setFound(null);
    // Once the bar is gone, and with it the field that had the focus.
    setTimeout(() => document.activeElement === document.body && toPages(), 0);
  };

  useReaderKeys(frame, scroller, {
    find: openFind,
    zoom: (step) => setZoom(step === 0 ? "width" : zoomStep(scale, step)),
    turn: (by) => go({ page: shown.current + by }),
    mark(by) {
      const order = readingOrder(firstParts(highlights), begins);
      if (order.length === 0) return say("Nothing is highlighted in this PDF");
      const now = order.findIndex((h) => h.id === marked);
      const near = by > 0 ? order.findIndex((h) => h.page >= shown.current) : order.findLastIndex((h) => h.page <= shown.current);
      const next = order[now >= 0 ? (now + by + order.length) % order.length : near >= 0 ? near : by > 0 ? 0 : order.length - 1]!;
      setOpened(null);
      setMarked(next.id);
      goToMark(next);
      say(`${next.text}, page ${next.page}`, { about: "pdf-highlight" });
    },
    open() {
      const h = highlights.find((one) => one.id === marked);
      if (h) openMark(h, h.rects[0]);
      return Boolean(h);
    },
    select() {
      setOpened(null);
      const h = highlights.find((one) => one.id === marked);
      const page = h && pageEl(h.page)?.getBoundingClientRect();
      const box = h?.rects[0] && viewBox(transformOf(h.page), h.rects[0]);
      words.startByKeys(page && box ? { top: page.top + box.top, left: page.left + box.left } : undefined);
    },
    arrow: words.arrow,
    back: jumps.back,
    escape() {
      // The clip tool lets go of its box, and then of itself.
      if (clipping) return false;
      if (words.passage || words.byKeys) drop();
      else if (opened) setOpened(null);
      else if (finding) closeFind();
      else if (marked) setMarked(null);
      else return jumps.hide();
      return true;
    },
    toggleList: () => setListOpen((on) => !on),
    toggleContents: () => setContents((on) => !on),
  });

  // Pages near the view, those a selection starts and ends on, and while clipping all that were seen, since the box sits in its page.
  const clipped = useRef(new Set<number>());
  const drawn = useMemo(() => {
    if (!layout) return [];
    if (!clipping) clipped.current.clear();
    const all = new Set([...words.pins, ...clipped.current]);
    for (let n = shown.from; n <= Math.min(shown.to, layout.tops.length); n++) all.add(n);
    if (clipping) all.forEach((n) => clipped.current.add(n));
    return [...all].filter((n) => n <= layout.tops.length).sort((a, b) => a - b);
  }, [layout, shown, words.pins, clipping]);

  const total = doc?.numPages ?? 0;
  const middle = useMemo(
    () => (total > 0 ? <ReaderBar page={shown.current} pages={total} scale={scale} zoom={zoom} onZoom={setZoom} onGo={jump} onDone={toPages} /> : undefined),
    [total, shown.current, scale, zoom, setZoom, jump],
  );
  const aside = useMemo(
    () => (total > 0 ? <AskAboutPages source={path} title={title} current={shown.current} pages={total} highlights={highlights} /> : undefined),
    [path, title, shown.current, total, highlights],
  );
  const more = useMemo<MenuEntry[]>(() => {
    const papers = PAPERS.map(({ value, label }) => ({ label, checked: paper === value, onSelect: () => usePaper.getState().setPaper(value) }));
    return info ? pdfMenuItems(info, { open: true, before: papers }) : papers;
  }, [info, paper]);
  const off = total === 0;
  const actions: PaneAction[] = [
    { id: "find", label: "Find in this PDF", icon: "search", keys: "Ctrl+F", disabled: off, active: finding, onSelect: () => (finding ? closeFind() : openFind()) },
    { id: "highlights", label: "Highlights", icon: "highlight", keys: "H", active: listOpen, onSelect: () => setListOpen((on) => !on) },
    { id: "contents", label: "Contents", icon: "list", keys: "O", disabled: off, active: contents, onSelect: () => setContents((on) => !on) },
    { id: "clip", label: "Clip a figure to the gallery", icon: "frame", disabled: off, active: clipping, onSelect: toggleClip },
  ];

  const clicked = opened && highlights.find((h) => h.id === opened.id);
  const current = opened?.id ?? marked;
  return (
    <ViewFrame title={title} width="full" className="kasten-reader-frame" count={count || undefined} middle={middle} aside={aside} actions={actions} more={more}>
      <div ref={frame} className="kasten-reader" data-paper={paper}>
        {unread && !problem && (
          <p className="kasten-reader-problem" role="status">
            The highlights of this PDF cannot be read, and nothing was changed in their file: {unread}
          </p>
        )}
        {doc && <MarksOffer doc={doc} source={path} ready={loaded && !unread} />}
        <div className="kasten-reader-body">
          {contents && doc && first && layout && <ReaderContents key={edition} doc={doc} first={first} layout={layout} current={shown.current} outline={outline} highlights={highlights} onGo={jump} />}
          <div className="kasten-reader-middle">
            {finding && doc && (
              <PdfFind doc={doc} current={shown.current} onMatches={setFound} onGo={(page, rect) => go({ page, y: rect[3] }, (scroller.current?.clientHeight ?? 0) * 0.3)} onClose={closeFind} focusRef={findAgain} />
            )}
            <div
              ref={scroller}
              className="kasten-reader-pages"
              tabIndex={0}
              role="group"
              aria-label="The pages"
              onScroll={onScroll}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={(event) => {
                if (event.button !== 0 || clipping) return;
                const { clientX, clientY } = event;
                const target = event.target as Element;
                window.setTimeout(() => after.current(clientX, clientY, target), 0);
              }}
            >
              {problem ? (
                <p className="kasten-reader-note" role="alert">
                  This PDF could not be opened: {problem}
                </p>
              ) : asking ? (
                <PasswordForm key={String(asking.wrong)} ask={asking} />
              ) : !doc || !first || !layout ? (
                opening && <p className="kasten-reader-note">Opening…</p>
              ) : (
                <div ref={sheet} className="kasten-reader-sheet" style={{ width: layout.width, height: layout.height }} onCopy={words.onCopy}>
                  {drawn.map((n) => (
                    <PdfPage
                      key={`${edition}-${n}`}
                      doc={doc}
                      number={n}
                      scale={layout.scales[n - 1]!}
                      size={layout.sizes[n - 1]!}
                      top={layout.tops[n - 1]!}
                      highlights={byPage.get(n) ?? NONE}
                      flashing={flash}
                      current={current}
                      found={(found?.doc === doc && found.boxes(n)) || null}
                      at={found?.doc === doc && found.at?.page === n ? found.at.index : null}
                      far={far}
                      onPage={onPage}
                      onDest={onDest}
                    />
                  ))}
                  {clipping && <ClipTool doc={doc} path={path} scale={scale} transformOf={transformOf} onStop={() => setClipping(false)} />}
                </div>
              )}
            </div>
            {words.byKeys && (
              <p className="kasten-reader-hint">
                Arrows move, with Shift they select more, 1 to 5 highlight, C comments, Esc stops
              </p>
            )}
            {jumps.offer !== null && !words.byKeys && (
              <button type="button" className="kasten-reader-back" title="Back to where you were (Alt+←)" onClick={jumps.back}>
                <Icon name="back" className="size-4" />
                Back to page {jumps.offer}
              </button>
            )}
            {words.passage && scroller.current && <SelectionBar anchor={words.passage.anchor} bounds={scroller.current} onPick={words.highlight} onClose={drop} />}
            {clicked && scroller.current && (
              <HighlightPop key={clicked.id} target={{ kind: "pdf", source: path, highlight: clicked }} anchor={opened.anchor} bounds={scroller.current} onClose={() => setOpened((now) => (now === opened ? null : now))} />
            )}
          </div>
          {listOpen && (
            <HighlightList
              source={path}
              highlights={highlights}
              begins={begins}
              current={current}
              onPick={(h) => {
                leave();
                pending.current = { source: path, highlight: partsOf(highlights, h.id)[0]?.id ?? h.id };
                show();
              }}
            />
          )}
        </div>
      </div>
    </ViewFrame>
  );
}
