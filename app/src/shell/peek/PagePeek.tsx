import "./peek.css";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import { longDay } from "../../lib/dates";
import { motionKind } from "../../lib/flip";
import { usePresence } from "../../lib/presence";
import { LazyBoard } from "../../features/boards/canvas/LazyBoard";
import { boxOf } from "../../features/browser/bounds";
import { useOccludes } from "../../features/browser/occlusion";
import { BlankDay, journalDayOf } from "../../features/journal/BlankDay";
import { useBoards } from "../../features/boards/store";
import { usePeek, type Peek } from "../../features/peek/store";
import { useDecks } from "../../features/slides/store";
import { useSources } from "../../features/sources/store";
import { LazyNotePage } from "../../features/workspace/page/LazyNotePage";
import { openKind, isStandaloneView } from "../../features/workspace/open-kind";
import { isStepButton } from "../../features/workspace/step";
import { useWorkspace } from "../../features/workspace/store";
import type { Place } from "../../features/workspace/tabs";
import { IconButton } from "../../ui/Button";
import { Modal } from "../../ui/Modal";
import { PdfReader } from "../lazy-views";
import { tabFace } from "../tab-face";
import { comeFrom, frameOf, growInto, seePeek, shownPage, type SeenPeek } from "./grow";
import { IconOrEmoji } from "../../ui/IconOrEmoji";
import { lineIcon } from "../../ui/glyph";
import { noteAt } from "../../features/workspace/tree";

/** A side peek slides out in this long (the base step, as peek.css). */
const SIDE_EXIT_MS = 140;

/** A peek waits this long at most for the full page under it. */
const WAIT_MS = 400;

const placeOf = (path: string): Place => ({ view: openKind(path), path });

/** A page shown over the view it was picked in (Notion's peeks): in the
 * center as a modal, or at the side. Escape or a click outside closes it;
 * its header opens it as a full page or moves it. The page itself is drawn
 * into a box of its own that both frames take, so moving it from one to the
 * other neither loads it again nor loses what is being written. */
export function PagePeek() {
  const peek = usePeek((s) => s.peek);
  // A side peek stays, sliding out, for a moment after it is closed.
  const { present, state } = usePresence(Boolean(peek), SIDE_EXIT_MS);
  const last = useRef<Peek | null>(null);
  if (peek) last.current = peek;
  const leaving = !peek && present && last.current?.mode === "side" && !grown.has(last.current) ? last.current : null;
  const shown = peek ?? leaving;
  const [page] = useState(() => {
    const box = document.createElement("div");
    box.className = "kasten-peek-body";
    return box;
  });
  useMovedPeek(page, shown?.mode ?? null);
  if (!shown) return null;
  // A deck or a diagram is not shown in a peek: it opens as a tab of its own.
  if (peek && isStandaloneView(openKind(peek.path))) return <DeckInstead path={peek.path} />;
  return (
    <>
      {shown.mode === "center" ? <CenterPeek peek={shown} page={page} /> : <SidePeek peek={shown} state={state} page={page} />}
      {createPortal(<PeekBody path={shown.path} />, page)}
    </>
  );
}

/** Peeks that were opened in full: they do not leave, they became the page. */
const grown = new WeakSet<Peek>();

/** Of a peek in the centre only what dimmed the window fades out: its page goes on elsewhere. */
function leaveEmpty(page: HTMLElement): void {
  const overlay = page.closest<HTMLElement>(".ui-overlay");
  if (overlay) overlay.dataset.leaves = "empty";
}

/** The frame a peek is moved to comes from where the last one stood, with the focus and the place in the page as they were. */
function useMovedPeek(page: HTMLElement, mode: Peek["mode"] | null): void {
  const last = useRef<{ mode: Peek["mode"] | null; seen: SeenPeek | null; scrolls: [Element, number][]; focus: Element | null }>({ mode, seen: null, scrolls: [], focus: null });
  // While drawing, the window still shows it where it was.
  if (last.current.mode !== mode) {
    const moved = last.current.mode !== null && mode !== null;
    if (moved) leaveEmpty(page);
    last.current = {
      mode,
      seen: moved ? seePeek(page) : null,
      scrolls: moved ? [...page.querySelectorAll(".kasten-page-main, [data-keep-scroll]")].map((el) => [el, el.scrollTop]) : [],
      focus: moved && page.contains(document.activeElement) ? document.activeElement : null,
    };
  }
  useLayoutEffect(() => {
    const { seen, scrolls, focus } = last.current;
    Object.assign(last.current, { seen: null, scrolls: [], focus: null });
    // A box that was taken from one place to another forgets both.
    for (const [el, top] of scrolls) el.scrollTop = top;
    (focus as HTMLElement | null)?.focus({ preventScroll: true });
    const frame = frameOf(page);
    if (!seen || !frame) return;
    // Its own way in is left out, and is there again for its way out.
    frame.dataset.moved = "";
    void getComputedStyle(frame).opacity;
    delete frame.dataset.moved;
    comeFrom(seen, frame);
  }, [page, mode]);
}

/** Where a peek at a deck ends up, should anything ask for one: a full tab. */
function DeckInstead({ path }: { path: string }) {
  useEffect(() => {
    usePeek.getState().close();
    useWorkspace.getState().openPath(path, "tab");
  }, [path]);
  return null;
}

/** Opens the page in full where it was peeked at. The pane gets it under the peek, which stays until the page is there and then
 * grows into it, so that the page is seen all the time. */
function openFull(peek: Peek, page: HTMLElement): void {
  const { close } = usePeek.getState();
  const { place, layout, openPath } = useWorkspace.getState();
  const pane = document.querySelector(`[data-pane-id="${CSS.escape(layout.focus)}"]`);
  if (!pane || motionKind() !== "slide") {
    close();
    openPath(peek.path);
    return;
  }
  const before = place.path === peek.path ? null : shownPage(pane);
  openPath(peek.path, "here");
  const asked = performance.now();
  const look = () => {
    // Closed or moved meanwhile: that holds.
    if (usePeek.getState().peek !== peek) return;
    const now = shownPage(pane);
    if ((!now || now === before) && performance.now() - asked < WAIT_MS) return void requestAnimationFrame(look);
    const seen = seePeek(page);
    grown.add(peek);
    leaveEmpty(page);
    flushSync(close);
    if (seen && now) growInto(seen, pane, now);
  };
  look();
}

/** Where a frame holds the page's box. */
function Slot({ page }: { page: HTMLElement }) {
  return <div className="kasten-peek-slot" ref={(slot) => void (slot && page.parentElement !== slot && slot.append(page))} />;
}

function CenterPeek({ peek, page }: { peek: Peek; page: HTMLElement }) {
  return (
    <Modal label="Page peek" onClose={() => usePeek.getState().close()} className="kasten-peek-center">
      <PeekHeader peek={peek} page={page} />
      <Slot page={page} />
    </Modal>
  );
}

function SidePeek({ peek, state, page }: { peek: Peek; state: "open" | "closing"; page: HTMLElement }) {
  // Over a browser tab's page it would be hidden behind it (a center peek is a Modal, which steps it aside).
  useOccludes(true, () => {
    const side = document.querySelector(".kasten-peek-side");
    return side ? boxOf(side.getBoundingClientRect()) : null;
  });
  useEffect(() => {
    // A press in the views behind closes it; menus and pickers the page
    // opens float outside them, so using those keeps it open. A press that
    // is itself a step (the toolbar's, the mouse's) closes it as its step.
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (isStepButton(event.button) || target?.closest?.("[data-steps]")) return;
      // The chat over the page is asked about what the peek shows.
      if (target?.closest?.("[data-peek-closes]") && !target.closest(".kasten-chat-dock, .kasten-ai-corner")) usePeek.getState().close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) usePeek.getState().close();
    };
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, []);
  return (
    <aside className="kasten-peek-side" role="dialog" aria-label="Page peek" data-state={state} inert={state === "closing" ? true : undefined}>
      <PeekHeader peek={peek} page={page} />
      <Slot page={page} />
    </aside>
  );
}

function PeekHeader({ peek, page }: { peek: Peek; page: HTMLElement }) {
  const notes = useWorkspace((s) => s.notes);
  const boards = useBoards((s) => s.list);
  const decks = useDecks((s) => s.list);
  const sources = useSources((s) => s.list) ?? [];
  const place = placeOf(peek.path);
  // A journal page is named by its day, written or not.
  const day = journalDayOf(peek.path);
  const face = day ? { icon: lineIcon("journal"), title: longDay(day) } : tabFace(place, notes, boards, sources, decks);
  const { close, setMode } = usePeek.getState();
  return (
    <header className="kasten-peek-head">
      <IconButton icon="expand" label="Open as full page" size="sm" onClick={() => openFull(peek, page)} />
      {peek.mode === "center" ? (
        <IconButton icon="peek-side" label="Open in side peek" size="sm" onClick={() => setMode("side")} />
      ) : (
        <IconButton icon="peek-center" label="Open in center peek" size="sm" onClick={() => setMode("center")} />
      )}
      <span className="kasten-peek-title">
        <IconOrEmoji icon={face.icon} /> {face.title}
      </span>
      <IconButton icon="close" label="Close" size="sm" onClick={close} />
    </header>
  );
}

function PeekBody({ path }: { path: string }) {
  const client = useWorkspace((s) => s.client);
  // A day picked on the calendar that nobody wrote in: made on writing.
  const day = journalDayOf(path);
  const blank = useWorkspace((s) => day !== null && !noteAt(s.notes, path));
  if (!client) return null;
  if (day && blank) return <BlankDay day={day} onMade={(made) => made !== path && usePeek.getState().open(made)} />;
  const place = placeOf(path);
  if (place.view === "boards") return <LazyBoard key={path} path={path} />;
  if (place.view === "highlights") return <PdfReader key={path} path={path} />;
  // A link followed in the peek shows its page here, as in Notion.
  return <LazyNotePage key={path} client={client} path={path} peek linksOpen="peek" />;
}
