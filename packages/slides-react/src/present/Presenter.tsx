// The presenter's view, always dark: the slide as it is on the audience's screen, large; beside it what comes next and the notes; over them
// the time, and how the talk stands against it; and at the foot every slide in a row and one quiet row of tools. It shows the deck it is
// given and follows the position it is given; a key or a button here asks for a move, and the caller sends it on, so the presenter's window
// can drive the audience's as well as follow it.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, type ReactNode, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ImageUrl } from "../render/index.ts";
import { LaterPart } from "../render/Boundary.tsx";
import type { AnimationLink } from "./animation/channel.ts";
import { playsAgain } from "./animation/SlideAnimations.tsx";
import type { LaserAt } from "./ink/model.ts";
import type { InkStore } from "./ink/store.ts";
import type { KeptTalk } from "./kept-talk.ts";
import { FIRST_PLACE } from "./magnify.ts";
import type { MediaChannel } from "./media.ts";
import type { Mirror } from "./mirror.ts";
import { comesNext } from "./next-words.ts";
import { type Direction, type Position, move, planOf, positionOf, samePosition, spotAt } from "./plan.ts";
import { SIDE_LEAST, SIDE_MAX, SIDE_MIN, WIDE_BAR, handleOfSplit, handleRange, splitOfHandle, tracks } from "./presenter-layout/layout.ts";
import { Splitter } from "./presenter-layout/Splitter.tsx";
import { useLayout } from "./presenter-layout/useLayout.ts";
import { TalkClock, TimeOfDay } from "./PresenterClock.tsx";
import { HeadNote, PresenterHead } from "./PresenterHead.tsx";
import { NextPanel } from "./PresenterPanels.tsx";
import { target, usePresenterKeys } from "./presenter-keys.ts";
import { PvIcon } from "./PvIcon.tsx";
import type { VoiceAsk, VoiceNow } from "../voice/talk-voice.ts";
import type { ShowLook } from "./show-look.ts";
import { SlideNow } from "./SlideNow.tsx";
import { SpokenNotes } from "./SpokenNotes.tsx";
import { stopwatchFrom, toggled } from "./stopwatch.ts";
import { keepTalkMinutes, talkMinutes } from "./talk-length.ts";
import { talkPlan } from "./talk-pace.ts";
import { useLastRun } from "./useLastRun.ts";
import { useNotesSize } from "./useNotesSize.ts";
import { type RehearsalSetup, useRehearsal } from "./useRehearsal.ts";
import "./presenter.css";
import "./presenter-layout/layout.css";

// The tools, the filmstrip and what opens over the view come up after the slide and the notes do.
const PresenterTools = lazy(async () => ({ default: (await import("./PresenterTools.tsx")).PresenterTools }));
const PenStrip = lazy(async () => ({ default: (await import("./PresenterTools.tsx")).PenStrip }));
const RehearsalBar = lazy(async () => ({ default: (await import("./RehearsalBar.tsx")).RehearsalBar }));
const KeyList = lazy(async () => ({ default: (await import("./KeyList.tsx")).KeyList }));
const Gallery = lazy(async () => ({ default: (await import("./SlidePicker.tsx")).Gallery }));
const Overview = lazy(async () => ({ default: (await import("./SlidePicker.tsx")).Overview }));
const QuestionLine = lazy(async () => ({ default: (await import("./QuestionLine.tsx")).QuestionLine }));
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
  /** "End of show" is on the audience's screen: the talk went on past its last slide. */
  last?: boolean;
  /** The show has ended, while a run-through was timed: the view stays for what it came to. */
  over?: boolean;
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
  /** The part of the slide that is shown larger, in both windows, or null. */
  magnified?: LaserAt | null;
  /** Asks the show to show a part of the slide larger, or all of it again (null). */
  onMagnify?: (at: LaserAt | null) => void;
  /** Keeps a question from the audience, with the slide it was asked at. With it Q opens a line for one. */
  onQuestion?: (text: string, slide: string | null) => void;
  /** Goes up by one each time the line for a question is to open here: Q was pressed in the show's window. */
  asked?: number;
  /** Where rehearsals are kept. With it the view can time a run-through; without it there are no rehearsal controls. */
  rehearsal?: RehearsalSetup;
  /** How the recording of the person's voice stands, and how to ask for something of it; without them there is no switch for it. */
  voice?: VoiceNow | null;
  onVoice?: (ask: VoiceAsk) => void;
  /** Where the timer is kept, for a view that is made again in the middle of the talk. */
  kept?: KeptTalk;
  /** Something the presenter should know about the deck, said once and put away with a click. */
  note?: string | null;
  /** A page the notes link to, open over them. */
  page?: ReactNode;
  onNoteRead?: () => void;
  /** The ink on the slide: with it the view draws, shows the ink of the audience's screen, and has the pen, the highlighter and the laser. */
  ink?: InkStore;
  /** The videos' link to the audience's window: with it the slide's embeds and videos are live here (muted) and play together with that window's. */
  media?: MediaChannel;
  /** The animations' link to the audience's window: with it they live here too, and do what they do there. */
  animations?: AnimationLink;
}

export { elapsedText } from "./PresenterClock.tsx";
export { moveOfKey } from "./presenter-keys.ts";

/** The deck's wording for "step 2 of 5". */
export function stepText(deck: Deck, step: number, steps: number): string {
  return deck.present.stepLabel.replaceAll("{n}", String(step)).replaceAll("{total}", String(steps));
}

export function Presenter(props: PresenterProps): JSX.Element {
  const { page = null, deck, imageUrl, position, paused, white = false, silent = false, last = false, over = false, since, onGo, onEnd, onClose, onSwapScreens, onLook, mirror, zoomed = null, onZoom, magnified = null, onMagnify, onQuestion, asked = 0, rehearsal, voice, onVoice, kept, note, onNoteRead, ink, media, animations } = props;
  const plan = useMemo(() => planOf(deck), [deck]);
  const spot = spotAt(plan, position);
  // The ink goes with the slide, as it does in the show.
  const slideId = spot?.slide.id ?? null;
  useEffect(() => {
    ink?.setSlide(slideId);
  }, [ink, slideId]);

  // What is open over the view: every slide in a grid, the list of keys, or the line for a question.
  const [open, setOpen] = useState<"slides" | "keys" | "question" | null>(null);
  const toggle = useCallback((what: "slides" | "keys" | "question") => () => setOpen((now) => (now === what ? null : what)), []);
  const close = useCallback(() => setOpen(null), []);
  useEffect(() => {
    if (asked > 0) setOpen("question");
  }, [asked]);

  // The part of the slide that is larger belongs to its slide: the next one is whole again.
  const larger = magnified !== null && magnified.slide === slideId;
  const place = useRef<LaserAt | null>(null);
  const magnify = useCallback(() => {
    if (slideId === null || last) return;
    const at = place.current?.slide === slideId ? place.current : { slide: slideId, ...FIRST_PLACE };
    onMagnify?.(larger ? null : at);
  }, [onMagnify, larger, slideId, last]);

  // Timing a run-through: the same position that is on the screen, never a move of its own. Its clock is then the window's clock.
  const rehearsing = useRehearsal(deck, spot ? { slide: spot.slide.id, step: spot.step } : null, rehearsal);

  // Esc puts away what is open, a picture or a part shown large, then the pen or the laser, before it asks to end the show.
  const inHand = useCallback((): boolean => {
    const held = ink?.getSnapshot();
    return held !== undefined && (held.tool !== null || held.laser);
  }, [ink]);
  const putDown = useCallback((): boolean => {
    if (rehearsing?.finished) {
      // Kept, it is put away; a run that is not kept yet is not lost to one stray press.
      if (rehearsing.finished.saved) rehearsing.discard();
    } else if (open !== null) setOpen(null);
    else if (zoomed !== null && onZoom) onZoom(null);
    else if (larger) onMagnify?.(null);
    else if (inHand()) {
      ink?.setTool(null);
      ink?.setLaser(false);
    } else return false;
    return true;
  }, [rehearsing, open, zoomed, onZoom, larger, onMagnify, inHand, ink]);

  const running = rehearsing?.phase === "running" || rehearsing?.phase === "paused";
  const finish = rehearsing?.finish;
  // The recording waits while the run does, and ends with it.
  const phase = rehearsing?.phase;
  const voiced = voice?.on === true;
  useEffect(() => {
    if (voiced) onVoice?.(phase === "paused" ? "pause" : phase === "running" ? "resume" : "off");
  }, [phase, voiced, onVoice]);
  useEffect(() => {
    if (over) finish?.();
  }, [over, finish]);
  const [watch, setWatch] = useState(() => kept?.read().watch ?? stopwatchFrom(since));
  useEffect(() => kept?.keep({ watch }), [kept, watch]);
  const toggleTimer = (): void => {
    if (!rehearsing || !running) setWatch((now) => toggled(now, Date.now()));
    else if (rehearsing.phase === "paused") rehearsing.resume();
    else rehearsing.pause();
  };
  const resetTimer = (): void => {
    if (rehearsing && running) rehearsing.restart();
    else setWatch(stopwatchFrom(Date.now()));
  };
  const [minutes, setMinutes] = useState(() => talkMinutes(deck.id));
  const setLength = useCallback(
    (next: number | null) => {
      keepTalkMinutes(deck.id, next);
      setMinutes(next);
    },
    [deck.id],
  );
  const lastRun = useLastRun(deck, rehearsal?.store, rehearsing?.finished?.saved === true);
  const times = useMemo(() => talkPlan(plan, minutes === null ? null : minutes * 60_000, lastRun), [plan, minutes, lastRun]);

  const { size, resize } = useNotesSize();
  const [scrolling, setScrolling] = useState(false);
  const toggleScrolling = useCallback(() => setScrolling((on) => !on), []);
  const root = useRef<HTMLDivElement>(null);
  const bodyBox = useRef<HTMLElement>(null);
  const sideBox = useRef<HTMLElement>(null);
  const controls = useLayout();
  const { layout, narrow } = controls;
  const { show, swap } = layout;
  const [toolsReady, setToolsReady] = useState(false);
  useEffect(() => setToolsReady(true), []);
  // The window that is opened for the speaker has the keys at once.
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
  }, []);
  const again = useMemo(() => animations !== undefined && playsAgain(deck.slides), [animations, deck]);
  // Past the last step the audience sees the calm end of the talk; a move back from there shows the last slide again.
  const atEnd = samePosition(move(plan, position, "right"), position);
  const hasEnd = onLook !== undefined && deck.present.loop !== true;
  const past = (key: Direction | "first" | "last"): boolean => {
    if (!hasEnd) return false;
    if (last) {
      if (key === "right" || key === "down") return true;
      onLook({ ended: false });
      return key === "left" || key === "up";
    }
    if (key !== "right" || !atEnd) return false;
    onLook({ ended: true });
    return true;
  };
  const { typed, endArmed } = usePresenterKeys({
    plan,
    position,
    paused,
    white,
    onGo,
    onPast: past,
    onEnd,
    onResize: resize,
    onToggleTimer: toggleTimer,
    onResetTimer: resetTimer,
    onEscape: putDown,
    onOverview: toggle("slides"),
    onKeys: toggle("keys"),
    onScrolling: toggleScrolling,
    onMagnify: onMagnify && magnify,
    onQuestion: onQuestion && toggle("question"),
    open: open !== null || Boolean(rehearsing?.finished),
    ...(onLook ? { onWhite: (on: boolean) => onLook({ white: on }), onFullscreen: () => onLook({ fullscreen: true }) } : {}),
    ...(again ? { onAgain: () => slideId !== null && animations?.again(slideId) } : {}),
  });

  // While the audience looks at a black or a white screen, Back and Next bring the slide back first, as their keys do. A slide that is
  // picked is shown.
  const blank = paused || white;
  const go = (key: Direction) => () => {
    if (blank) onGo(position, false);
    else if (!past(key)) onGo(target(plan, position, key));
  };
  const pick = useCallback((at: Position) => onGo(at, false), [onGo]);
  const next = useMemo(() => comesNext(plan, position), [plan, position]);
  const toNext = (): void => {
    const at = next.slide ? positionOf(plan, next.slide.slide.id) : null;
    if (at) pick(at);
  };

  const showSide = show.next || show.notes;
  const together = show.now && showSide;
  const nowPanel = show.now ? (
    <SlideNow key="now" deck={deck} plan={plan} spot={spot} imageUrl={imageUrl} ink={ink} media={media} animations={animations} mirror={mirror} inHand={inHand} zoomed={zoomed} onZoom={onZoom} magnified={magnified} onMagnify={onMagnify} onPlace={(at) => (place.current = at)} />
  ) : null;
  const nextPanel = show.next ? <NextPanel key="next" deck={deck} plan={plan} imageUrl={imageUrl} position={position} next={next} then={layout.then} onNext={toNext} /> : null;
  const notesPanel = show.notes ? (
    <section key="notes" className="ks-pv-notes" aria-label="Speaker notes">
      <SpokenNotes notes={spot?.slide.notes} slide={slideId} step={spot?.step ?? 0} size={size} scrolling={scrolling} />
      {page ? <LaterPart on={[page]}>{page}</LaterPart> : null}
    </section>
  ) : null;

  // Three of them under each other would leave no room for a line of the notes, so in a narrow window the next slide is beside them.
  const sideBar =
    show.next && show.notes ? (
      <Splitter key="side-bar" orientation={narrow ? "vertical" : "horizontal"} label="Resize the next slide and the notes" value={layout.side} min={SIDE_MIN} max={SIDE_MAX} container={sideBox} onChange={controls.setSide} onReset={() => controls.resetSplitter("side")} />
    ) : null;
  const sideShare = narrow ? Math.max(layout.side, 0.36) : layout.side;
  const side = showSide ? (
    <aside key="side" ref={sideBox} className="ks-pv-side" style={narrow ? { gridTemplateColumns: tracks(sideBar ? sideShare : null, undefined, WIDE_BAR) } : { gridTemplateRows: tracks(sideBar ? sideShare : null) }}>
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
  const bodyTracks = narrow ? { gridTemplateRows: tracks(together ? first : null, swap ? [SIDE_LEAST, 0] : [0, SIDE_LEAST]) } : { gridTemplateColumns: tracks(together ? first : null, undefined, WIDE_BAR) };

  const says = (
    <>
      {typed !== "" ? <HeadNote>Go to slide {typed}  ↵</HeadNote> : null}
      {endArmed ? <HeadNote>Press Esc again to end the show</HeadNote> : null}
      {blank ? <HeadNote>The audience sees a {paused ? "black" : "white"} screen</HeadNote> : null}
      {last ? <HeadNote>The audience sees the end of the show</HeadNote> : null}
      {silent ? <HeadNote fact="silent">The show is not answering</HeadNote> : null}
      {note ? (
        <span className="ks-pv-fact ks-pv-jump" data-fact="note">
          <span role="status">{note}</span>
          <button type="button" className="ks-pv-button is-small" onClick={onNoteRead}>
            OK
          </button>
        </span>
      ) : null}
    </>
  );
  const later = toolsReady ? [slideId] : null;
  return (
    <div ref={root} className="ks-presenter" tabIndex={-1}>
      <PresenterHead
        title={deck.title}
        time={show.clock ? <TalkClock watch={watch} rehearsing={rehearsing} minutes={minutes} plan={times} slide={slideId} step={spot?.step ?? 0} steps={spot?.steps ?? 0} onToggle={toggleTimer} onReset={resetTimer} onMinutes={setLength} /> : null}
        clock={show.clock ? <TimeOfDay /> : null}
        notes={says}
        rehearsal={
          rehearsing && running ? (
            <LaterPart on={[slideId]}>
              <RehearsalBar rehearsing={rehearsing} voice={voice} onVoice={onVoice} />
            </LaterPart>
          ) : null
        }
        onSwapScreens={onSwapScreens}
        onEnd={onEnd}
        onClose={onClose}
      />
      <main ref={bodyBox} className={narrow ? "ks-pv-body is-stacked" : "ks-pv-body"} style={bodyTracks}>
        {swap ? [side, bar, nowPanel] : [nowPanel, bar, side]}
      </main>
      <footer className="ks-pv-foot">
        <div className="ks-pv-controls">
          <button type="button" className="ks-pv-step" onClick={go("left")} disabled={!blank && !last && samePosition(target(plan, position, "left"), position)} aria-label="Back" title="Back (←)">
            <PvIcon name="chevron-left" size={22} />
          </button>
          <span className="ks-pv-where">
            <span className="ks-pv-fact" data-fact="slide">
              <span className="ks-pv-hidden">Slide </span>
              {spot ? (plan.numbers.get(spot.slide.id) ?? 0) : 0} / {plan.count}
            </span>
            {spot && spot.steps > 0 ? (
              <span className="ks-pv-fact" data-fact="step">
                {stepText(deck, spot.step, spot.steps)}
              </span>
            ) : null}
          </span>
          <button type="button" className="ks-pv-step is-next" onClick={go("right")} disabled={!blank && (last || (atEnd && !hasEnd))} aria-label="Next" title="Next (→ or Space)">
            <PvIcon name="chevron-right" size={22} />
          </button>
        </div>
        {later ? (
          <LaterPart on={later}>
            {ink ? <PenStrip ink={ink} /> : null}
            {layout.gallery && !narrow ? <Gallery deck={deck} plan={plan} imageUrl={imageUrl} current={slideId} onGo={pick} /> : null}
            <PresenterTools
              ink={ink}
              zoom={onMagnify ? { on: larger, toggle: magnify } : undefined}
              blank={blank}
              onBlank={() => onGo(position, !blank)}
              controls={controls}
              white={white}
              initial={{ loop: deck.present.loop === true, auto: deck.present.autoAdvance ?? 0 }}
              onLook={onLook}
              onOverview={toggle("slides")}
              onKeys={toggle("keys")}
              onResize={resize}
              scrolling={scrolling}
              onScrolling={toggleScrolling}
              onRehearse={rehearsing && rehearsing.phase === "idle" ? rehearsing.start : undefined}
              onQuestion={onQuestion && toggle("question")}
              onClose={onEnd ? onClose : undefined}
            />
          </LaterPart>
        ) : null}
      </footer>
      {open !== null ? (
        <LaterPart on={[slideId]}>
          {open === "slides" ? (
            <Overview deck={deck} plan={plan} imageUrl={imageUrl} current={slideId} onGo={pick} onClose={close} />
          ) : open === "keys" ? (
            <KeyList ink={ink !== undefined} show={onLook !== undefined} again={again} onClose={close} />
          ) : (
            <QuestionLine onKeep={(text) => onQuestion?.(text, slideId)} onClose={close} />
          )}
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
