// Presenting a deck: a window-sized stage, on reveal.js through `@revealjs/react`, that shows the deck's slides one at a
// time with the renderer, at their own size. reveal.js does the moving (keys, steps, backup slides, the overview, the
// black screen, morphs); everything a slide looks like is the renderer's. Nothing is fetched: it all runs offline.

import { Deck as RevealDeck, type DeckProps } from "@revealjs/react";
import type { Deck } from "@kasten-slides/wasm";
import type { RevealApi } from "reveal.js";
import { type CSSProperties, type JSX, lazy, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

import { decidedDeck } from "../animation/undecided.ts";
import type { AnimationHost } from "../editor/animation-host.ts";
import type { PageAccess } from "../embed/usePageText.ts";
import type { ImageUrl } from "../render/index.ts";
import { createAnimationLink } from "./animation/channel.ts";
import { withAgain } from "./animation/extras.ts";
import { playsAgain } from "./animation/SlideAnimations.tsx";
import { PresentContext } from "./context.ts";
import { DeckTree } from "./DeckTree.tsx";
import { inkExtras } from "./ink/extras.ts";
import { InkTools } from "./ink/InkTools.tsx";
import type { Stroke } from "./ink/model.ts";
import { InkStore } from "./ink/store.ts";
import { createMediaLink } from "./media.ts";
import { readKeepInk, readPictureZoom, writeKeepInk } from "./options.ts";
import { type Matte, matteColor } from "./matte.ts";
import { type Position, type RevealState, clampPosition, fromState, planOf, samePosition, spotAt, startPosition } from "./plan.ts";
import { installRevealCss } from "./reveal-css.ts";
import { attachChrome } from "./runtime/chrome.js";
import type { Chrome, ShowScreens } from "./runtime/chrome.js";
import { revealConfig } from "./runtime/config.js";
import { keepFit } from "./runtime/fit.js";
import { animateMorph, matchSlides } from "./runtime/morph.js";
import { transitionListener } from "./runtime/transitions.js";
import { ScrollView } from "./ScrollView.tsx";
import { BEAT_MS, imagesOf } from "./show-images.ts";
import { useReadyPictures } from "./ready-pictures.ts";
import { PresentStore } from "./store.ts";
import type { PresentSync } from "./sync.ts";
import { type ShowLook, applyLook } from "./show-look.ts";
import { locator, useShowLinks } from "./useShowLinks.tsx";
import { useLinkTabs, useStageFocus } from "./useStage.ts";
import { useShowSync } from "./useShowSync.ts";
import { EndScreen } from "./EndScreen.tsx";
import { OverStore, bothExtras, overExtras } from "./show-over.ts";
import { showIcon } from "./show-icons.ts";
import type { TalkVoice } from "../voice/talk-voice.ts";
import { useTalkVoice } from "../voice/useTalkVoice.ts";
import { useLarger } from "./useLarger.ts";
import { LaterPart } from "../render/Boundary.tsx";
import { AudioLayer } from "./audio/AudioLayer.tsx";
import { DeckFontStyle } from "../editor/fonts/DeckFonts.tsx";
import "./present.css";

// All the slides, the notes and the line for a question: after the first slide is up.
type Over = { default: typeof import("./ShowOver.tsx").ShowOver };
let overHere: Over | null = null;
const loadOver = async (): Promise<Over> => (overHere ??= { default: (await import("./ShowOver.tsx")).ShowOver });
// Fetched by then, it answers at once: React holds back for 300 ms what comes after a wait, however short the wait was.
const ShowOver = lazy(() => (overHere ? ({ then: (told: (over: Over) => void) => told(overHere as Over) } as unknown as Promise<Over>) : loadOver()));

export interface PresentModeProps {
  deck: Deck;
  /** Where to begin: the place of a slide among the deck's slides, hidden ones counted. */
  start: number;
  /** How many of that slide's steps are up already; none when left out. */
  step?: number;
  /** Turns an image path stored in the deck into a URL the page can load. Give a function that stays the same between renders. */
  imageUrl: ImageUrl;
  /** Called when the person leaves (Esc, or the button in the scroll view). */
  onExit(): void;
  /** Called with the id of the slide that comes on the screen. */
  onSlide?: (id: string) => void;
  /** Called with each slide and step the audience is taken to, and with null when they see the end of the talk. */
  onPlace?: (slide: string | null, step: number) => void;
  /** The link to the presenter's window, if one is open: the two follow each other. */
  sync?: PresentSync | null;
  /** What the S key does. */
  onPresenter?: () => void;
  /** The talk is a rehearsal: the presenter's window is told, with the deck, to start timing it. This window shows nothing of it. */
  rehearse?: boolean;
  /** Records what is said on each slide of a rehearsal, once the presenter's window asks for it. */
  voice?: TalkVoice;
  /** When the talk began, in milliseconds; now when left out. A show that is put up again after it threw is still the same talk. */
  since?: number;
  /** Something for the person presenting to know: it goes to their window, and is not shown here. */
  note?: string | null;
  /** What the F key does, where the host has a better full screen than the page's own. */
  fullscreen?: () => void;
  /** The slides one at a time (the default), or the deck as one page that scrolls, with its notes. */
  view?: "slides" | "scroll";
  /** The colour round the slide on a screen of another shape than the slide's own: black when left out. The slide itself is always whole and centred. */
  matte?: Matte;
  /** Whether reveal.js's arrows and progress bar show. Off when left out: a show is the slide and nothing else. */
  controls?: boolean;
  /** The mouse toolbar at the bottom left, shown while the pointer moves. Off when left out. */
  toolbar?: boolean;
  /** The calm last screen after the last slide. On when left out; a deck that goes round never has it. */
  endScreen?: boolean;
  /** Keeps a question from the audience, with the slide it was asked at. */
  onQuestion?: (text: string, slide: string | null) => void;
  /** Given what was drawn in the show, by slide, as it goes. */
  onInk?: (drawn: ReadonlyMap<string, readonly Stroke[]>) => void;
  /** The displays the show may be on, for the toolbar's menu and the presenter's "Swap screens". Without it the show has no such choice. */
  screens?: ShowScreens;
  /**
   * What the host gives the slides to do with pages of its own: read the pages a deck embeds, open a web address, and show a page
   * in a panel at the side when a link to it is followed. Without it those links do nothing (a web address opens a window).
   */
  pages?: Partial<PageAccess>;
  /** What the living animations of the deck are opened with. Without it they show their stills. */
  animations?: AnimationHost | undefined;
  /** Something went wrong that only the person presenting should hear of. */
  onTrouble?: ((words: string) => void) | undefined;
}

export { BEAT_MS, imagesOf };

/** The events of reveal.js that change where the person is. */
const MOVES = ["ready", "slidechanged", "fragmentshown", "fragmenthidden", "overviewshown", "overviewhidden", "paused", "resumed"] as const;

function SlideShow({ deck: given, start, step: from = 0, imageUrl, onExit, onSlide, onPlace, sync, onPresenter, rehearse, voice, since: began, note, fullscreen, matte = "black", controls = false, toolbar = false, endScreen = true, onQuestion, onInk, screens, pages, animations: files, onTrouble }: PresentModeProps): JSX.Element {
  // An animation nobody has decided about does not stand in front of an audience: the original does.
  const deck = useMemo(() => decidedDeck(given), [given]);
  const plan = useMemo(() => planOf(deck), [deck]);
  // One store for the whole show: an edit of the deck makes a new plan, and the show stays where it is (kept inside the new plan).
  const [store] = useState(() => new PresentStore(startPosition(plan, start, from)));
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  // Slides near the one on the screen are drawn a moment after it, so that getting to a slide is never held up by them.
  const later = useDeferredValue(snapshot.position);
  useReadyPictures(plan, later, imageUrl);
  const [reveal, setReveal] = useState<RevealApi | null>(null);
  const [started, setStarted] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const applying = useRef(false);
  const since = useRef(began ?? Date.now());
  // Ink and videos: each window keeps its own and tells the other what changes (through the link, which may come and go).
  const [ink] = useState(() => {
    const made = new InkStore({
      ink: (event) => latest.current.sync?.post({ type: "ink", ink: event }),
      laser: (at) => latest.current.sync?.post({ type: "pointer", at }),
    });
    made.setKeep(readKeepInk(), true);
    return made;
  });
  const [over] = useState(
    () =>
      new OverStore({
        magnify: (at) => latest.current.sync?.post({ type: "magnify", at }),
        ended: (ended) => latest.current.tellEnded(ended),
        askThere: () => {
          const { sync: link } = latest.current;
          if (!link) return false;
          link.post({ type: "question" });
          void link.front?.();
          return true;
        },
      }),
  );
  const { ended, open: opened, notes: noted } = useSyncExternalStore(over.subscribe, over.getSnapshot);
  const [media] = useState(() => createMediaLink((event) => latest.current.sync?.post({ type: "media", media: event })));
  const [animations] = useState(() =>
    createAnimationLink({ leads: true, host: files, post: (word) => latest.current.sync?.post({ type: "animation", word }), onTrouble: (words) => latest.current.onTrouble?.(words) }),
  );
  useEffect(() => () => animations.close(), [animations]);
  // Read when used: reveal.js's handlers are made once, and the plan, the store and the link change under them.
  // What the presenter's toolbar asks of this showing (see show-look.ts) goes to reveal.js and the chrome once they are up.
  const looks = useRef<((look: ShowLook) => void) | null>(null);
  const look = useCallback((asked: ShowLook) => looks.current?.(asked), []);
  const chrome = useRef<Chrome | null>(null);
  const uncover = useCallback(() => chrome.current?.uncover() ?? false, []);
  const size = deck.size;
  const spot = spotAt(plan, snapshot.position);
  const here = spot?.slide.id;
  const step = spot?.step ?? 0;
  const again = useMemo(() => playsAgain(deck.slides), [deck]);
  const tellEnded = useCallback(
    (on: boolean) => {
      if (reveal && !applying.current) sync?.post({ type: "state", state: { ...reveal.getState(), white: store.getSnapshot().white, ended: on } });
    },
    [reveal, sync, store],
  );
  const now = { onExit, onPresenter, fullscreen, sync, plan, store, screens, toolbar, ink, look, uncover, size, tellEnded, onInk, onTrouble, animations, here: here ?? null, playsAgain: again };
  const latest = useRef(now);
  useEffect(() => {
    latest.current = now;
  });

  useLayoutEffect(() => installRevealCss(), []);

  // The deck was edited: the plan is new, and the place stays inside it. The ink follows the slide the place is on.
  useEffect(() => {
    const now = store.getSnapshot();
    const kept = clampPosition(plan, now.position);
    if (!samePosition(kept, now.position)) store.set({ ...now, position: kept });
    ink.setSlide(spotAt(plan, kept)?.slide.id ?? null);
  }, [plan, store, ink]);
  useEffect(() => {
    if (here !== undefined) onSlide?.(here);
  }, [here, onSlide]);
  useEffect(() => {
    if (here !== undefined) onPlace?.(ended ? null : here, step);
  }, [here, step, ended, onPlace]);
  useLarger(stage, over, ink, here);
  useTalkVoice(voice, sync, here, step);
  const focusStage = useCallback(() => stage.current?.focus({ preventScroll: true }), []);
  const toPosition = useCallback(
    (at: Position) => {
      reveal?.slide(at.h, at.v, at.f);
      uncover();
    },
    [reveal, uncover],
  );
  const ask = useCallback((text: string) => onQuestion?.(text, here ?? null), [onQuestion, here]);
  const asked = useCallback((text: string, slide: string | null) => onQuestion?.(text, slide), [onQuestion]);
  // Fetched while nobody waits for it, so that G and Q answer at once.
  useEffect(() => {
    if (!started) return;
    const timer = setTimeout(() => void loadOver().catch(() => {}), 1500);
    return () => clearTimeout(timer);
  }, [started]);
  // What was drawn is handed on as the show goes: whether to keep it is asked where the deck can be changed.
  useEffect(
    () => () => {
      const drawn = ink.drawn();
      if (drawn.size > 0) latest.current.onInk?.(drawn);
    },
    [ink],
  );
  // The choice to keep ink is the person's, for the next show too.
  useEffect(() => {
    let kept = ink.getSnapshot().keep;
    return ink.subscribe(() => {
      const now = ink.getSnapshot().keep;
      if (now !== kept) writeKeepInk((kept = now));
    });
  }, [ink]);

  const links = useShowLinks({ deck, plan, reveal, pages, stage });
  const { follow } = links;
  const context = useMemo(() => ({ pages, onLink: follow, media: media.channel, animations: animations.channel, ink }), [pages, follow, media, animations, ink]);

  useLinkTabs(stage, snapshot.position, deck);
  useStageFocus(stage);

  // The pointer goes after 2 s at rest; the arrows and the progress bar are the person's choice (off to begin with).
  // The deck's own choices: go back to the first slide after the last, and move on by itself after some seconds (a kiosk).
  const looped = deck.present.loop === true;
  const seconds = deck.present.autoAdvance ?? 0;
  // (Rust calls the first `looped`, the file and the types `loop`.)
  const config = useMemo(
    () =>
      revealConfig(deck.size, {
        autoAnimateMatcher: matchSlides,
        controls,
        progress: controls,
        hideCursorTime: 2000,
        loop: looped,
        autoSlide: seconds > 0 ? Math.round(seconds * 1000) : 0,
      }) as DeckProps["config"],
    [deck.size.w, deck.size.h, controls, looped, seconds],
  );

  // Once reveal.js is up: follow it, give it the presentation's keys and morphs, and take it to where the person asked to begin.
  const teardown = useRef<(() => void) | null>(null);
  const ready = useCallback((instance: RevealApi) => {
    // The plan and the store are read each time they are used: the deck may be edited, and the plan made again, while the show runs.
    const tell = (state: RevealState) => {
      if (!applying.current) latest.current.sync?.post({ type: "state", state });
    };
    const commit = () => {
      const { plan: current, store: held, ink: drawn } = latest.current;
      const state = instance.getState();
      // The black screen takes the white one's place (chrome.js).
      const white = held.getSnapshot().white && !state.paused;
      const next = { position: fromState(current, state), overview: Boolean(state.overview), paused: Boolean(state.paused), white };
      // The ink goes with the slide (or waits for it, when it is kept), before the new slide is drawn.
      const slide = spotAt(current, next.position)?.slide.id ?? null;
      if (slide !== drawn.getSnapshot().slide || next.position.f !== held.getSnapshot().position.f) over.onSlide();
      drawn.setSlide(slide);
      // In step with reveal.js, before it goes on (a morph measures the slides as they are drawn by then). The time it takes is
      // measured (`ks-present:draw`), for a check that a step or a slide starts to show within 50 ms.
      const began = performance.now();
      flushSync(() => void held.set(next));
      performance.measure("ks-present:draw", { start: began });
      tell({ ...state, white });
    };
    for (const type of MOVES) instance.on(type, commit);
    instance.on("autoanimate", animateMorph as unknown as EventListener);
    // reveal.js cuts from slide to slide, and the transition of the slide the person arrives on is played over the cut.
    const arrives = transitionListener() as unknown as EventListener;
    instance.on("slidechanged", arrives);
    const made = attachChrome(instance, tools.current as HTMLElement, {
      locate: (number) => locator(latest.current.plan)(number),
      extras: withAgain(
        bothExtras(
          overExtras(over, () => latest.current.ink.getSnapshot().slide, true),
          inkExtras(latest.current.ink),
        ),
        latest.current.playsAgain,
        () => latest.current.here !== null && latest.current.animations.again(latest.current.here),
      ),
      ...(endScreen ? { onEnd: () => over.setEnded(true) } : {}),
      // With one screen the tools come with the pointer; with a presenter's window they are there, and a mouse over the slide leaves it bare.
      toolbarAnywhere: () => !latest.current.sync && latest.current.ink.getSnapshot().tool === null,
      icon: showIcon,
      onExit: () => latest.current.onExit(),
      ...(latest.current.onPresenter ? { onPresenter: () => latest.current.onPresenter?.() } : {}),
      onWhite: (white) => {
        const { store: held } = latest.current;
        held.set({ ...held.getSnapshot(), white });
        tell({ ...instance.getState(), white });
      },
      ...(latest.current.fullscreen ? { fullscreen: () => latest.current.fullscreen?.() } : {}),
      ...(stage.current ? { fullscreenTarget: stage.current } : {}),
      toolbar: latest.current.toolbar,
      zoomPictures: readPictureZoom(),
      // Read when used, so a show that gets its screens late (or loses them) is followed.
      ...(latest.current.screens
        ? {
            screens: {
              list: () => latest.current.screens?.list() ?? Promise.resolve([]),
              swap: () => latest.current.screens?.swap(),
              moveTo: (label: string) => latest.current.screens?.moveTo(label),
              identify: () => latest.current.screens?.identify?.(),
            },
          }
        : {}),
    });
    chrome.current = made;
    looks.current = (asked) => applyLook(asked, { reveal: instance, stage: stage.current, chrome: made, onEnded: (on) => over.setEnded(on) });
    // The slides are laid out again when the window is full screen or on another display, and never wider than the screen.
    const fit = keepFit(instance, () => ({ w: latest.current.size.w, h: latest.current.size.h }));
    // The pen's button shows pressed while it is in hand; a pen and the laser are not in hand together.
    const shown = latest.current.ink;
    let last: string | null = null;
    const showTool = () => {
      const { tool } = shown.getSnapshot();
      if (tool === last) return;
      last = tool;
      made.setPressed("pen", tool === "pen");
      made.setPressed("highlighter", tool === "highlighter");
      if (tool) made.laser(false);
    };
    const stopTool = shown.subscribe(showTool);
    // So do the buttons of what lies over the slide.
    const showOver = () => {
      const { larger, notes } = over.getSnapshot();
      made.setPressed("magnify", larger !== null);
      made.setPressed("notes", notes);
    };
    const stopOver = over.subscribe(showOver);
    teardown.current = () => {
      for (const type of MOVES) instance.off(type, commit);
      instance.off("autoanimate", animateMorph as unknown as EventListener);
      instance.off("slidechanged", arrives);
      stopTool();
      stopOver();
      looks.current = null;
      chrome.current = null;
      fit();
      made.destroy();
    };
    const held = latest.current.store;
    const at: Position = held.getSnapshot().position;
    instance.slide(at.h, at.v, at.f);
    setReveal(instance);
    requestAnimationFrame(() => setStarted(true));
  }, []);
  useEffect(
    () => () => {
      teardown.current?.();
      teardown.current = null;
    },
    [],
  );

  // A slide that cannot be drawn is said to the person presenting; the audience goes on looking at the one before it.
  const [broken, setBroken] = useState<string | null>(null);
  const onBroken = useCallback((slide: string) => setBroken(`Slide ${latest.current.plan.numbers.get(slide) ?? ""} could not be drawn. The audience still sees the one before it.`), []);

  // The presenter's window: the deck when it comes, then where the talk is and what changed in the deck (useShowSync.ts).
  useShowSync({ reveal, sync, deck, imageUrl, rehearse, note: broken ?? note, since, applying, media, ink, animations, over, onQuestion: asked, pages, latest });

  // The slide is whole and centred at its own proportions whatever the screen is; what is left round it is the matte.
  const bars = useMemo(() => matteColor(deck, matte), [deck.theme, matte]);

  return (
    <div
      ref={stage}
      className={`ks-show${started ? "" : " is-starting"}`}
      role="dialog"
      aria-label={`Presenting ${deck.title}`}
      tabIndex={-1}
      data-paused={snapshot.paused || undefined}
      data-matte={matte}
      style={{ "--ks-show-matte": bars } as CSSProperties}
      {...links.on}
    >
      <PresentContext.Provider value={context}>
        <RevealDeck className="ks-show-reveal" config={config} onReady={ready}>
          <DeckTree plan={plan} position={snapshot.position} before={snapshot.before} overview={snapshot.overview} around={later.h} imageUrl={imageUrl} onBroken={onBroken} />
        </RevealDeck>
      </PresentContext.Provider>
      <div ref={tools} className="ks-show-chrome" />
      <InkTools store={ink} />
      <AudioLayer plan={plan} position={snapshot.position} imageUrl={imageUrl} />
      <DeckFontStyle fonts={deck.present.fonts} imageUrl={imageUrl} />
      {links.open}
      {ended ? <EndScreen hints={!sync} onLeave={onExit} onBack={() => over.setEnded(false)} /> : null}
      {opened !== null || noted ? (
        <LaterPart on={[opened, noted]}>
          <ShowOver over={over} deck={deck} plan={plan} spot={ended ? null : spot} imageUrl={imageUrl} onGo={toPosition} onQuestion={ask} onClosed={focusStage} />
        </LaterPart>
      ) : null}
    </div>
  );
}

/** The presentation, over the whole window. */
export function PresentMode(props: PresentModeProps): JSX.Element {
  return props.view === "scroll" ? <ScrollView deck={props.deck} imageUrl={props.imageUrl} onExit={props.onExit} /> : <SlideShow {...props} />;
}
