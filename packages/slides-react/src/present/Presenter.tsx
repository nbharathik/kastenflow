// The presenter's view: the slide as it is on the audience's screen at the step it is at, the next step or slide, the
// speaker notes (their type size changes with Ctrl + and Ctrl -), how long the talk has gone on, the time, and where in the
// slide's steps the talk is. It shows the deck it is given and follows the position it is given; a key or a button here asks for
// a move, and the caller sends it on, so the presenter's window can drive the audience's as well as follow it.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { SlideView } from "../render/index.ts";
import type { ImageUrl } from "../render/index.ts";
import { LaterPart, SlideBoundary } from "../render/Boundary.tsx";
import type { AnimationLink } from "./animation/channel.ts";
import { SlideAnimations, playsAgain } from "./animation/SlideAnimations.tsx";
import type { InkStore } from "./ink/store.ts";
import type { KeptTalk } from "./kept-talk.ts";
import { LazyLiveLayer } from "./LazyLiveLayer.tsx";
import type { MediaChannel } from "./media.ts";
import { type Mirror, mirrorHandlers, pictureHandlers } from "./mirror.ts";
import { Notes } from "./notes.tsx";
import { type Direction, type Position, type Spot, move, planOf, samePosition, spotAt } from "./plan.ts";
import { Fit } from "./presenter-layout/Fit.tsx";
import { SIDE_LEAST, SIDE_MAX, SIDE_MIN, handleOfSplit, handleRange, splitOfHandle, tracks } from "./presenter-layout/layout.ts";
import { Splitter } from "./presenter-layout/Splitter.tsx";
import { useLayout } from "./presenter-layout/useLayout.ts";
import { PresenterClock } from "./PresenterClock.tsx";
import { target, usePresenterKeys } from "./presenter-keys.ts";
import type { ShowLook } from "./show-look.ts";
import { stopwatchFrom, toggled } from "./stopwatch.ts";
import { type RehearsalSetup, useRehearsal } from "./useRehearsal.ts";
import "./presenter.css";
import "./presenter-layout/layout.css";

// The ink tools and the run-through's bar and summary come up after the slide and the notes do.
const InkTools = lazy(async () => ({ default: (await import("./ink/PresenterInk.tsx")).InkTools }));
const InkLayer = lazy(async () => ({ default: (await import("./ink/InkLayer.tsx")).InkLayer }));
const InkKeys = lazy(async () => ({ default: (await import("./ink/PresenterInk.tsx")).InkKeys }));
const LayoutMenu = lazy(async () => ({ default: (await import("./presenter-layout/LayoutMenu.tsx")).LayoutMenu }));
const PresenterToolbar = lazy(async () => ({ default: (await import("./PresenterToolbar.tsx")).PresenterToolbar }));
const RehearsalBar = lazy(async () => ({ default: (await import("./RehearsalBar.tsx")).RehearsalBar }));
const KeyList = lazy(async () => ({ default: (await import("./KeyList.tsx")).KeyList }));
const Gallery = lazy(async () => ({ default: (await import("./SlidePicker.tsx")).Gallery }));
const Overview = lazy(async () => ({ default: (await import("./SlidePicker.tsx")).Overview }));
const Zoomed = lazy(async () => ({ default: (await import("./SlidePicker.tsx")).Zoomed }));
const RehearsalSummary = lazy(async () => ({ default: (await import("./RehearsalSummary.tsx")).RehearsalSummary }));

export interface PresenterProps {
  deck: Deck;
  imageUrl: ImageUrl;
  /** Where the audience is. */
  position: Position;
  /** The black screen is up on the audience's screen. */
  paused: boolean;
  /** The white screen is up there. */
  white?: boolean;
  /** Nothing has been heard from the show for a while: the view stays as it was, and says so. */
  silent?: boolean;
  /** When the talk began, in milliseconds. */
  since: number;
  /** Asks for the audience to be taken to a position, and to have its black screen up, or its slide back from under a black or a white one. */
  onGo(position: Position, paused?: boolean): void;
  /** Escape was pressed with nothing else to put away: the show is to end. */
  onEnd?: () => void;
  /** The presenter closed the view. */
  onClose?: () => void;
  /** The presenter asked for the show and this view to change screens. A button appears when it is given. */
  onSwapScreens?: () => void;
  /** The toolbar asks the show for a setting, for this showing only (full screen, the white screen, the cursor, numbers, loop, auto-advance). */
  onLook?: (look: ShowLook) => void;
  /** With it, the mouse over the slide here is shown on the audience's screen, and a click on the slide is a click there. */
  mirror?: Mirror;
  /** The element id of the picture the show has up large, or null. */
  zoomed?: string | null;
  /** Asks the show to show a picture large, or to put it away (null). */
  onZoom?: (element: string | null) => void;
  /** Where rehearsals are kept. With it the view can time a run-through; without it there are no rehearsal controls. */
  rehearsal?: RehearsalSetup;
  /** Where the timer is kept, for a view that is made again in the middle of the talk. */
  kept?: KeptTalk;
  /** Something the presenter should know about the deck, said once and put away with a click. */
  note?: string | null;
  onNoteRead?: () => void;
  /** The ink on the slide: with it the view draws, shows the ink of the audience's screen, and has the pen, the highlighter and the laser. */
  ink?: InkStore;
  /** The videos' link to the audience's window: with it the slide's embeds and videos are live here (muted) and play together with that window's. */
  media?: MediaChannel;
  /** The animations' link to the audience's window: with it they live here too, and do what they do there. */
  animations?: AnimationLink;
}

const NOTES_SIZES = [12, 13, 14, 16, 18, 20, 24, 28, 32, 40, 48];
const SIZE_KEY = "kasten-slides-presenter-notes-size";

function savedSize(): number {
  try {
    const stored = Number(localStorage.getItem(SIZE_KEY));
    return NOTES_SIZES.includes(stored) ? stored : 18;
  } catch {
    return 18;
  }
}

export { elapsedText } from "./PresenterClock.tsx";
export { moveOfKey } from "./presenter-keys.ts";

/** The deck's wording for "step 2 of 5". */
export function stepText(deck: Deck, step: number, steps: number): string {
  return deck.present.stepLabel.replaceAll("{n}", String(step)).replaceAll("{total}", String(steps));
}

export function Presenter({ deck, imageUrl, position, paused, white = false, silent = false, since, onGo, onEnd, onClose, onSwapScreens, onLook, mirror, zoomed = null, onZoom, rehearsal, kept, note, onNoteRead, ink, media, animations }: PresenterProps): JSX.Element {
  const plan = useMemo(() => planOf(deck), [deck]);
  const spot = spotAt(plan, position);
  // The ink goes with the slide, as it does in the show.
  const slideId = spot?.slide.id ?? null;
  useEffect(() => {
    ink?.setSlide(slideId);
  }, [ink, slideId]);
  // What is open over the view: every slide in a grid, or the list of keys.
  const [over, setOver] = useState<"slides" | "keys" | null>(null);
  const toggleOverview = useCallback(() => setOver((open) => (open === "slides" ? null : "slides")), []);
  const toggleKeys = useCallback(() => setOver((open) => (open === "keys" ? null : "keys")), []);
  // Esc puts away what is open, a picture shown large, then the pen or the laser, before it asks to end the show.
  const putDown = useCallback((): boolean => {
    if (over !== null) {
      setOver(null);
      return true;
    }
    if (zoomed !== null && onZoom) {
      onZoom(null);
      return true;
    }
    const held = ink?.getSnapshot();
    if (!ink || !held || (held.tool === null && !held.laser)) return false;
    ink.setTool(null);
    ink.setLaser(false);
    return true;
  }, [ink, over, zoomed, onZoom]);
  const inHand = useCallback((): boolean => {
    const held = ink?.getSnapshot();
    return held !== undefined && (held.tool !== null || held.laser);
  }, [ink]);
  const mouse = mirror && slideId !== null ? mirrorHandlers(mirror, slideId, inHand) : {};
  const ahead = move(plan, position, "right");
  const nextSpot = samePosition(ahead, position) ? null : spotAt(plan, ahead);
  // Timing a run-through: the same position that is on the screen, never a move of its own.
  const rehearsing = useRehearsal(deck, spot ? { slide: spot.slide.id, step: spot.step } : null, rehearsal);
  const [watch, setWatch] = useState(() => kept?.read().watch ?? stopwatchFrom(since));
  useEffect(() => kept?.keep({ watch }), [kept, watch]);
  const [size, setSize] = useState(savedSize);
  const root = useRef<HTMLDivElement>(null);
  const nowBox = useRef<HTMLElement>(null);
  // The picture the show has up large, as this view draws it.
  const [zoomedPicture, setZoomedPicture] = useState<{ src: string; alt: string } | null>(null);
  useLayoutEffect(() => {
    const picture = zoomed === null ? null : nowBox.current?.querySelector<HTMLImageElement>(`[data-el="${CSS.escape(zoomed)}"] img.ks-image-pic`);
    setZoomedPicture(picture ? { src: picture.currentSrc || picture.src, alt: picture.alt } : null);
  }, [zoomed]);
  const bodyBox = useRef<HTMLElement>(null);
  const sideBox = useRef<HTMLElement>(null);
  const controls = useLayout();
  const { layout, narrow } = controls;
  const { show, swap } = layout;
  const toggleTimer = useCallback(() => setWatch((now) => toggled(now, Date.now())), []);
  const resetTimer = useCallback(() => setWatch(stopwatchFrom(Date.now())), []);

  const resize = useCallback((by: number | "reset") => {
    setSize((current) => {
      const at = by === "reset" ? NOTES_SIZES.indexOf(18) : Math.min(Math.max(NOTES_SIZES.indexOf(current) + by, 0), NOTES_SIZES.length - 1);
      const next = NOTES_SIZES[at] ?? 18;
      try {
        localStorage.setItem(SIZE_KEY, String(next));
      } catch {
        // The size is only not kept.
      }
      return next;
    });
  }, []);

  // The toolbar is fetched after the slide and the notes are drawn, so it never holds them up.
  const [toolsReady, setToolsReady] = useState(false);
  useEffect(() => setToolsReady(true), []);
  // The window that is opened for the speaker has the keys at once.
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  const lookable = onLook ? { onWhite: (on: boolean) => onLook({ white: on }), onFullscreen: () => onLook({ fullscreen: true }) } : {};
  const again = useMemo(() => animations !== undefined && playsAgain(deck.slides), [animations, deck]);
  const { typed, endArmed } = usePresenterKeys({ plan, position, paused, white, onGo, onEnd, onResize: resize, onToggleTimer: toggleTimer, onResetTimer: resetTimer, onEscape: putDown, onOverview: toggleOverview, onKeys: toggleKeys, open: over !== null, ...lookable, ...(again ? { onAgain: () => slideId !== null && animations?.again(slideId) } : {}) });

  // While the audience looks at a black or a white screen, Back and Next bring the slide back first, as their keys do. A slide that is
  // picked is shown.
  const blank = paused || white;
  const go = (key: Direction) => () => (blank ? onGo(position, false) : onGo(target(plan, position, key)));
  const pick = useCallback((at: Position) => onGo(at, false), [onGo]);
  const stepLabel = spot && spot.steps > 0 ? stepText(deck, spot.step, spot.steps) : "No steps";

  // The two steps or slides after the next one, for the "Then" strip.
  const thenSpots: Spot[] = [];
  if (layout.then && nextSpot) {
    let at = ahead;
    for (let i = 0; i < 2; i++) {
      const after = move(plan, at, "right");
      const found = samePosition(after, at) ? null : spotAt(plan, after);
      if (!found) break;
      thenSpots.push(found);
      at = after;
    }
  }
  const thumb = (of: Spot) => (
    <SlideBoundary size={deck.size} on={[of.slide, of.step]}>
      <SlideView deck={deck} slide={of.slide} number={plan.numbers.get(of.slide.id) ?? 0} count={plan.count} step={of.steps > 0 ? of.step : undefined} mode="thumbnail" imageUrl={imageUrl} />
    </SlideBoundary>
  );

  const showSide = show.next || show.notes;
  const together = show.now && showSide;
  const nowPanel = show.now ? (
    <section key="now" ref={nowBox} className="ks-pv-now" aria-label="Slide now">
      <Fit deck={deck}>
        {spot ? (
          <SlideBoundary size={deck.size} on={[spot.slide, spot.step]}>
            <div className="ks-show-slide" style={{ width: deck.size.w, height: deck.size.h }} {...mouse}>
              <SlideAnimations slide={spot.slide} step={spot.step} live channel={animations?.channel}>
                <SlideView deck={deck} slide={spot.slide} number={plan.numbers.get(spot.slide.id) ?? 0} count={plan.count} step={spot.steps > 0 ? spot.step : undefined} mode="present" imageUrl={imageUrl} />
              </SlideAnimations>
              {media ? <LazyLiveLayer deck={deck} slide={spot.slide} step={spot.step} imageUrl={imageUrl} media={media} /> : null}
              {ink ? (
                <LaterPart on={[slideId]}>
                  <InkLayer store={ink} aspect={deck.size.h / deck.size.w} />
                </LaterPart>
              ) : null}
            </div>
          </SlideBoundary>
        ) : null}
      </Fit>
      {zoomedPicture ? (
        <LaterPart on={[zoomed]}>
          <Zoomed src={zoomedPicture.src} alt={zoomedPicture.alt} onClose={() => onZoom?.(null)} pointing={mirror && slideId !== null ? pictureHandlers(mirror, slideId) : undefined} />
        </LaterPart>
      ) : null}
    </section>
  ) : null;
  const nextPanel = show.next ? (
    <section key="next" className="ks-pv-next" aria-label="Next">
      <h2 className="ks-pv-heading">{nextSpot ? (nextSpot.slide.id === spot?.slide.id ? "Next step" : "Next slide") : "End of the talk"}</h2>
      {nextSpot ? <Fit deck={deck}>{thumb(nextSpot)}</Fit> : null}
      {thenSpots.length > 0 ? (
        <div className="ks-pv-then" aria-label="Then">
          <span className="ks-pv-then-label">Then…</span>
          {thenSpots.map((of) => (
            <Fit key={`${of.slide.id}:${of.step}`} deck={deck} strip>
              {thumb(of)}
            </Fit>
          ))}
        </div>
      ) : null}
    </section>
  ) : null;
  const notesPanel = show.notes ? (
    <section key="notes" className="ks-pv-notes" aria-label="Speaker notes">
      <div className="ks-pv-notes-head">
        <h2 className="ks-pv-heading">Notes</h2>
        <span className="ks-pv-sizes">
          <button type="button" className="ks-pv-button is-small" onClick={() => resize(-1)} title="Smaller (Ctrl -)" aria-label="Smaller notes">
            A−
          </button>
          <button type="button" className="ks-pv-button is-small" onClick={() => resize(1)} title="Larger (Ctrl +)" aria-label="Larger notes">
            A+
          </button>
        </span>
      </div>
      <div className="ks-pv-notes-text" style={{ fontSize: size }}>
        {spot?.slide.notes && spot.slide.notes.trim() !== "" ? <Notes markdown={spot.slide.notes} /> : <p className="ks-pv-none">No notes on this slide.</p>}
      </div>
    </section>
  ) : null;

  // Three of them under each other would leave no room for a line of the notes, so in a narrow window the next slide is beside them.
  const sideBar =
    show.next && show.notes ? (
      <Splitter key="side-bar" orientation={narrow ? "vertical" : "horizontal"} label="Resize the next slide and the notes" value={layout.side} min={SIDE_MIN} max={SIDE_MAX} container={sideBox} onChange={controls.setSide} onReset={() => controls.resetSplitter("side")} />
    ) : null;
  const side = showSide ? (
    <aside key="side" ref={sideBox} className="ks-pv-side" style={narrow ? { gridTemplateColumns: tracks(sideBar ? layout.side : null) } : { gridTemplateRows: tracks(sideBar ? layout.side : null) }}>
      {nextPanel}
      {sideBar}
      {notesPanel}
    </aside>
  ) : null;
  const [lo, hi] = handleRange(layout);
  const bar = together ? (
    <Splitter
      key="bar"
      orientation={narrow ? "horizontal" : "vertical"}
      label={narrow ? "Resize the slide and the rest" : "Resize the slide and the side column"}
      value={handleOfSplit(layout)}
      min={lo}
      max={hi}
      container={bodyBox}
      onChange={(handle) => controls.setSplit(splitOfHandle(layout, handle))}
      onReset={() => controls.resetSplitter("split")}
    />
  ) : null;
  const first = swap ? 1 - layout.split : layout.split;
  const bodyTracks = narrow ? { gridTemplateRows: tracks(together ? first : null, swap ? [SIDE_LEAST, 0] : [0, SIDE_LEAST]) } : { gridTemplateColumns: tracks(together ? first : null) };

  return (
    <div ref={root} className="ks-presenter" tabIndex={-1}>
      <header className="ks-pv-head">
        <h1 className="ks-pv-title">{deck.title}</h1>
        <span className="ks-pv-fact" data-fact="slide">
          Slide {spot ? (plan.numbers.get(spot.slide.id) ?? 0) : 0} / {plan.count}
        </span>
        <span className="ks-pv-fact" data-fact="step">
          {stepLabel}
        </span>
        {show.clock ? <PresenterClock watch={watch} onToggle={toggleTimer} onReset={resetTimer} /> : null}
        {typed !== "" ? (
          <span className="ks-pv-fact ks-pv-jump" role="status">
            Go to slide {typed}  ↵
          </span>
        ) : null}
        {endArmed ? (
          <span className="ks-pv-fact ks-pv-jump" role="status">
            Press Esc again to end the show
          </span>
        ) : null}
        {blank ? (
          <span className="ks-pv-fact ks-pv-jump" role="status">
            The audience sees a {paused ? "black" : "white"} screen
          </span>
        ) : null}
        {silent ? (
          <span className="ks-pv-fact ks-pv-jump" data-fact="silent" role="status">
            The show is not answering
          </span>
        ) : null}
        {note ? (
          <span className="ks-pv-fact ks-pv-jump" data-fact="note">
            <span role="status">{note}</span>
            <button type="button" className="ks-pv-button is-small" onClick={onNoteRead}>
              OK
            </button>
          </span>
        ) : null}
        <button type="button" className="ks-pv-button" aria-pressed={over === "slides"} onClick={toggleOverview} title="Every slide in a grid (G)">
          All slides
        </button>
        <LaterPart on={[slideId]}>
          <LayoutMenu controls={controls} />
        </LaterPart>
        {onSwapScreens ? (
          <button type="button" className="ks-pv-button" onClick={onSwapScreens}>
            Swap screens
          </button>
        ) : null}
        {onClose ? (
          <button type="button" className="ks-pv-button" onClick={onClose}>
            Close
          </button>
        ) : null}
      </header>

      <div className="ks-pv-middle">
        <main ref={bodyBox} className={narrow ? "ks-pv-body is-stacked" : "ks-pv-body"} style={bodyTracks}>
          {swap ? [side, bar, nowPanel] : [nowPanel, bar, side]}
        </main>
        {layout.gallery && toolsReady && !narrow ? (
          <LaterPart on={[slideId]}>
            <Gallery deck={deck} plan={plan} imageUrl={imageUrl} current={slideId} onGo={pick} />
          </LaterPart>
        ) : null}
      </div>
      <footer className="ks-pv-foot">
        <div className="ks-pv-controls">
          <button type="button" className="ks-pv-button" onClick={go("left")} disabled={!blank && samePosition(target(plan, position, "left"), position)}>
            Back
          </button>
          <button type="button" className="ks-pv-button is-primary" onClick={go("right")} disabled={!blank && samePosition(ahead, position)}>
            Next
          </button>
          <button type="button" className="ks-pv-button" aria-pressed={blank} onClick={() => onGo(position, !blank)}>
            {blank ? "Show the slide" : "Black screen"}
          </button>
        </div>
        <LaterPart on={[slideId]}>
          {toolsReady ? <PresenterToolbar plan={plan} position={position} paused={paused} white={white} watch={watch} initial={{ loop: deck.present.loop === true, auto: deck.present.autoAdvance ?? 0 }} onGo={onGo} onToggleTimer={toggleTimer} onResetTimer={resetTimer} onResize={resize} onLook={onLook} onSwapScreens={onSwapScreens} /> : null}
          {ink ? <InkTools store={ink} pickers always /> : null}
          {rehearsing ? <RehearsalBar rehearsing={rehearsing} /> : null}
        </LaterPart>
      </footer>
      <LaterPart on={[slideId]}>{ink ? <InkKeys store={ink} /> : null}</LaterPart>
      {over !== null ? (
        <LaterPart on={[slideId]}>
          {over === "slides" ? <Overview deck={deck} plan={plan} imageUrl={imageUrl} current={slideId} onGo={pick} onClose={() => setOver(null)} /> : <KeyList ink={ink !== undefined} show={onLook !== undefined} again={again} onClose={() => setOver(null)} />}
        </LaterPart>
      ) : null}
      {rehearsing?.finished ? (
        <Suspense fallback={null}>
          <RehearsalSummary deck={deck} record={rehearsing.finished.record} comparison={rehearsing.finished.comparison} saved={rehearsing.finished.saved} error={rehearsing.finished.error} onSave={rehearsing.save} onDiscard={rehearsing.discard} />
        </Suspense>
      ) : null}
    </div>
  );
}
