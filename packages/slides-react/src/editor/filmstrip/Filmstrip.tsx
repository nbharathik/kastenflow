import { type CSSProperties, type JSX, type KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { dispatchKey } from "../commands/index.ts";
import { lintOf } from "../lint/service.ts";
import { addSlide } from "../new-slide.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { useEditorValue } from "../useEditor.ts";
import { useUiState } from "../useUi.ts";
import { useNews } from "../../use-kept.ts";
import { ArchivedSection } from "./ArchivedSection.tsx";
import { DragBadge } from "./DragBadge.tsx";
import { TalkLength } from "./TalkLength.tsx";
import { FilmstripFrame, useFilmstripWidth } from "./FilmstripGrip.tsx";
import { keptLists } from "./kept-lists.ts";
import { collapseSelection, jumpShown, selectEvery, stepShown } from "./keys.ts";
import { FRAME, SECTION_H, backupWidth, entryOf, foldedAt, gapAt, gapShifts, hasTag, layoutFilmstrip, sectionOf, thumbHeight, thumbWidth, visibleIds } from "./model.ts";
import { NewSlideButton } from "./NewSlideButton.tsx";
import { TagBar } from "./TagBar.tsx";
import { type Drop, type Spot, planMove, useReorder } from "./reorder.ts";
import { openSlideMenu, pickSection, pickSlide, slidesOfSection } from "./picking.ts";
import { useGapShifts, useLanding, useRowMotion } from "./row-motion.ts";
import { type RowHandlers, SectionHeader, SlideRow } from "./SlideRow.tsx";
import { useImageUrl, useThumbDeck } from "./SlideThumb.tsx";
import { useSteadily } from "./steadily.ts";
import { nearWindow, useScrollWindow } from "./useScrollWindow.ts";
import "./filmstrip.css";

/** Thumbnails are drawn this far (in pixels) beyond the window on either side, so scrolling meets them ready. */
const AHEAD = 600;
/** A drag still counts as over the list this far to either side of it. */
const REACH = 80;

/** The slides down the left, as thumbnails. */
export function Filmstrip({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element {
  const deck = useEditorValue(session, (state) => state.deck);
  const shown = useEditorValue(session, (state) => state.slideId);
  const selection = useEditorValue(session, (state) => state.slideSelection);
  const [folded, setFolded] = useState(() => keptLists(ui).folded);
  // A tag picked at the top lists only the slides that have it.
  const [only, setOnly] = useState(() => keptLists(ui).only);
  useEffect(() => void Object.assign(keptLists(ui), { folded, only }), [ui, folded, only]);
  const scroller = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const viewport = useScrollWindow(scroller);
  const prefix = useId();
  const imageUrl = useImageUrl(session);
  const thumbDeck = useThumbDeck(deck);
  const service = useMemo(() => lintOf(session), [session]);
  // Lint flags the slides here only when the person asked for the badges; with them off it does no work at all.
  const badges = useUiState(ui).lintBadges;
  useEffect(() => (badges ? service.retain() : undefined), [service, badges]);
  const lint = badges ? service : null;

  // The width the person chose for the filmstrip decides how big the thumbnails are, and so how tall a row is.
  // In a narrow editor it is slim, whatever was chosen (`chrome/room.ts`).
  const sized = useFilmstripWidth(ui);
  const thumb = thumbWidth(sized.width);
  const layout = useMemo(() => layoutFilmstrip(deck, folded, thumb, only), [deck.slides, deck.sections, deck.size, folded, thumb, only]);
  const latest = useRef(layout);
  latest.current = layout;
  // Where slides that were in the hand were put down, so that the rows do not glide to places they already made room at.
  const landing = useRef<Drop | null>(null);
  // Slides that move go to their new places, and a new slide slides in, unless the motion setting is off.
  useRowMotion(list, scroller, layout, landing);
  // A slide that is gone from the deck leaves its row behind for a moment, folding away; the ids are known before the rows go.
  const known = useRef<readonly string[]>([]);
  const leaving = useRef<ReadonlySet<string>>(new Set());
  const nowIds = new Set(deck.slides.map((slide) => slide.id));
  leaving.current = new Set(known.current.filter((id) => !nowIds.has(id)));
  useLayoutEffect(() => {
    known.current = [...nowIds];
  });
  // Select all, from the Edit menu or a right click, takes every slide that can be seen (a folded section hides its own).
  useEffect(() => ui.areas.register("slides", () => selectEvery(session, visibleIds(latest.current))), [ui, session]);

  const toggleSection = useCallback((key: string) => {
    setFolded((now) => {
      const next = new Set(now);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }, []);

  const renameSection = useCallback((at: string, title: string) => session.slides.renameSection(at, title), [session]);
  // The name of a section picks its slides, and the list has the keys from then on (Delete and the copy keys are about the slides).
  const pickInSection = useCallback(
    (key: string) => {
      pickSection(session, key);
      list.current?.focus({ preventScroll: true });
    },
    [session],
  );

  // ---- reordering

  const locate = useCallback(
    (x: number, y: number): Spot | null => {
      const box = list.current?.getBoundingClientRect();
      if (!box || x < box.left - REACH || x > box.right + REACH) return null;
      return { gap: gapAt(latest.current, y - box.top, session.state.deck.slides.length) };
    },
    [session],
  );
  const frameOf = useCallback((id: string) => list.current?.querySelector<HTMLElement>(`.ks-fs-row[data-slide="${id}"] .ks-fs-frame`) ?? null, []);
  const onDrop = useCallback((drop: Drop) => {
    landing.current = drop;
  }, []);
  const reorder = useReorder({ session, locate, scroller, frameOf, onDrop });
  const { drag } = reorder;
  // With slides in the hand over the list, the rows close up where they were taken from and open a gap where they would land.
  const into = useMemo(() => {
    const folded = drag?.spot ? foldedAt(layout, drag.spot.gap) : null;
    return folded && drag?.spot && (drag.copy || planMove(deck.slides.map((slide) => slide.id), drag.ids, drag.spot.gap).changed) ? folded : null;
  }, [layout, deck.slides, drag]);
  const shifts = useMemo(() => (drag?.spot ? gapShifts(layout, new Set(drag.ids), drag.spot.gap, into !== null ? "into" : drag.copy ? "copy" : "move") : null), [layout, drag, into]);
  useGapShifts(list, shifts);
  useLanding(list, landing, drag !== null);

  // ---- the place in the list, kept for the host (a deck put away and brought back is scrolled where it was)

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    if (ui.memory.filmstripScroll > 0) element.scrollTop = ui.memory.filmstripScroll;
    const onScroll = () => ui.remember({ filmstripScroll: Math.round(element.scrollTop) });
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => element.removeEventListener("scroll", onScroll);
  }, [ui]);

  // ---- following the shown slide

  // A slide that is shown from somewhere else is scrolled to; a section that hides it opens.
  const reveal = useRef(true);
  const revealed = useNews();
  useLayoutEffect(() => {
    if (revealed(shown)) reveal.current = true;
  }, [shown]);
  useLayoutEffect(() => {
    const element = scroller.current;
    const entry = entryOf(layout, shown);
    if (!reveal.current || !element || !entry) return;
    reveal.current = false;
    const room = element.clientHeight;
    if (room <= 0) return;
    const margin = 8;
    // The rows start below the tags, which stay at the top of the list over the rows scrolled under them.
    const bar = list.current?.offsetTop ?? 0;
    const top = entry.top + bar;
    if (top < element.scrollTop + bar + margin) element.scrollTop = Math.max(0, top - bar - margin);
    else if (top + entry.height > element.scrollTop + room - margin) element.scrollTop = top + entry.height - room + margin;
    // Kept at once, not when the scroll is told of: an effect that runs again before that would put the list back where it was.
    if (Math.round(element.scrollTop) !== ui.memory.filmstripScroll) ui.remember({ filmstripScroll: Math.round(element.scrollTop) });
  }, [shown, layout, ui]);
  const unfolded = useNews();
  useEffect(() => {
    const section = sectionOf(session.state.deck, shown);
    if (unfolded(shown) && section && folded.has(section.startsAt)) toggleSection(section.startsAt);
  }, [shown]);

  // A tag that no slide has any more lists nothing: every slide comes back.
  useEffect(() => {
    if (only !== null && !deck.slides.some((slide) => hasTag(slide, only))) setOnly(null);
  }, [deck.slides, only]);
  // Another slide is shown (a new one, or one picked from a grid or a search) that lacks the tag: the list would show nothing of it, so every slide comes back.
  useEffect(() => {
    if (only === null) return;
    const slide = session.state.deck.slides.find((s) => s.id === shown);
    if (slide && !hasTag(slide, only)) setOnly(null);
  }, [shown]);

  // ---- the pointer

  const handlers = useMemo<RowHandlers>(
    () => ({
      down: (event, id) => reorder.begin(event, id),
      click: (event, id) => {
        if (!reorder.swallowClick()) pickSlide(session, visibleIds(latest.current), event, id);
      },
      menu: (event, id) => {
        event.preventDefault();
        list.current?.focus({ preventScroll: true });
        openSlideMenu(session, ui, id, { x: event.clientX, y: event.clientY });
      },
      leaving,
    }),
    [session, ui, reorder.begin, reorder.swallowClick],
  );

  // ---- the keyboard

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const plain = !event.ctrlKey && !event.metaKey && !event.altKey;
    const seen = visibleIds(layout);
    const stop = () => event.preventDefault();
    if (plain && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      stop();
      stepShown(session, seen, event.key === "ArrowDown" ? 1 : -1, event.shiftKey);
    } else if (plain && (event.key === "Home" || event.key === "End")) {
      stop();
      jumpShown(session, seen, event.key === "Home" ? "first" : "last", event.shiftKey);
    } else if (plain && !event.shiftKey && (event.key === "ArrowLeft" || event.key === "ArrowRight")) {
      // Left folds the section the shown slide is in, and right opens it again.
      const section = sectionOf(session.state.deck, shown);
      if (section && folded.has(section.startsAt) === (event.key === "ArrowRight")) toggleSection(section.startsAt);
      if (section) stop();
    } else if (plain && !event.shiftKey && event.key === "Enter") {
      // As in every slide editor: Enter in the list of slides adds one after the slide shown, and shows it.
      stop();
      addSlide(session, ui, { after: shown });
    } else if (plain && !event.shiftKey && event.key === "Tab") {
      // Tab goes on to the slide itself, as the eye does.
      stop();
      const root = list.current?.closest(".ks-editor") ?? document;
      root.querySelector<HTMLElement>(".ks-stage")?.focus();
    } else if (event.key === "Escape") {
      if (collapseSelection(session)) stop();
    } else if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && (event.key.toLowerCase() === "a" || event.code === "KeyA")) {
      stop();
      selectEvery(session, seen);
    } else if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
      stop();
      const box = document.getElementById(`${prefix}${shown}`)?.getBoundingClientRect();
      ui.openContextMenu({ kind: "slide", x: (box?.left ?? 0) + 40, y: (box?.top ?? 0) + 20 });
    } else if (dispatchKey(event.nativeEvent, { session, ui }, "filmstrip")) {
      // The command marked the browser's event; mark React's copy of it too, as the keys above do, for any handler further up that reads it.
      event.preventDefault();
    }
  };

  // ---- what is drawn

  // The slides near the window have their pictures: those in it first, then the ones scrolling would meet.
  const near = layout.entries.flatMap((entry) => (entry.kind === "slide" && nearWindow(viewport, entry.top, entry.height, AHEAD) ? [entry] : []));
  const drawn = useSteadily([...near.filter((entry) => nearWindow(viewport, entry.top, entry.height, 0)), ...near].map((entry) => entry.id));

  // The sizes of a row and its thumbnail are set here once and used by the stylesheet, so they are the numbers the layout was worked out with.
  const sizes = {
    height: layout.height,
    "--fs-row": `${layout.rowHeight}px`,
    "--fs-section": `${SECTION_H}px`,
    "--fs-w": `${thumb + FRAME}px`,
    "--fs-h": `${thumbHeight(deck.size, thumb) + FRAME}px`,
    "--fs-bw": `${backupWidth(thumb) + FRAME}px`,
    "--fs-bh": `${thumbHeight(deck.size, backupWidth(thumb)) + FRAME}px`,
  } as CSSProperties;
  const chosen = new Set(selection);
  const moving = drag && !drag.copy ? new Set(drag.ids) : null;
  // A header says it is picked when the slides picked are exactly its own, two or more (one slide is only the slide shown).
  const pickedSections = new Set<string>();
  if (chosen.size > 1) {
    for (const entry of layout.entries) {
      if (entry.kind !== "header") continue;
      const own = slidesOfSection(deck, entry.key);
      if (own.length === chosen.size && own.every((id) => chosen.has(id))) pickedSections.add(entry.key);
    }
  }

  const strip = (
    <div
      ref={scroller}
      className="ks-filmstrip"
      onPointerDown={(event) => {
        // Bare space of the list (beside or below the slides) is a press on the list: what was selected on the slide is let go, and the
        // list has the keys. The slides stay as they were picked.
        if (event.button === 0 && (event.target === event.currentTarget || event.target === list.current)) {
          session.select([]);
          list.current?.focus({ preventScroll: true });
        }
      }}
      onDoubleClick={(event) => {
        // Empty space between and below the slides adds one.
        if (event.target === event.currentTarget || event.target === list.current) addSlide(session, ui);
      }}
      onContextMenu={(event) => {
        // The empty space of the list has a menu of its own (the rows and headers open theirs and are not this).
        if (event.target !== event.currentTarget && event.target !== list.current) return;
        event.preventDefault();
        list.current?.focus({ preventScroll: true });
        ui.openContextMenu({ kind: "filmstrip", x: event.clientX, y: event.clientY });
      }}
    >
      <TagBar session={session} ui={ui} deck={deck} picked={selection.length > 0 ? selection : [shown]} only={only} onOnly={setOnly} />
      <div
        ref={list}
        className={`ks-fs-list${drag ? " is-dragging" : ""}${drag?.spot ? " is-shifted" : ""}`}
        role="listbox"
        aria-label="Slides"
        aria-multiselectable="true"
        aria-activedescendant={entryOf(layout, shown) ? `${prefix}${shown}` : undefined}
        tabIndex={0}
        style={sizes}
        onKeyDown={onKeyDown}
      >
        {layout.entries.map((entry) =>
          entry.kind === "header" ? (
            <SectionHeader
              key={`section-${entry.key}`}
              name={entry.key}
              title={entry.section.title}
              count={entry.count}
              collapsed={entry.collapsed}
              toggle={toggleSection}
              ui={ui}
              rename={renameSection}
              menu={handlers.menu}
              pick={pickInSection}
              picked={pickedSections.has(entry.key)}
              into={into === entry.key}
            />
          ) : (
            <SlideRow
              key={entry.id}
              slide={entry.slide}
              index={entry.index}
              count={deck.slides.length}
              backup={entry.backup}
              deck={thumbDeck}
              shown={entry.id === shown}
              selected={chosen.has(entry.id)}
              dragging={moving?.has(entry.id) ?? false}
              thumb={drawn.has(entry.id)}
              width={thumb}
              imageUrl={imageUrl}
              domId={`${prefix}${entry.id}`}
              handlers={handlers}
              lint={lint}
            />
          ),
        )}
        <DragBadge drag={drag} badge={reorder.badge} />
      </div>
      <NewSlideButton session={session} ui={ui} />
      <ArchivedSection session={session} deck={deck} thumbDeck={thumbDeck} imageUrl={imageUrl} width={thumb} />
    </div>
  );
  return (
    <FilmstripFrame width={sized.width} onResize={sized.set} onKeep={sized.keep}>
      {strip}
      <TalkLength session={session} ui={ui} deck={deck} />
    </FilmstripFrame>
  );
}
