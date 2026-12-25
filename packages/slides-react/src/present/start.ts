// Starting a presentation from the editor: the deck as it is now, from the first slide or the one on the screen, with the
// presenter's window if asked. The editor's default "present" action calls this, and a host that wants to do it another way
// gives its own action instead.

import type { Deck } from "@kasten-slides/wasm";

import type { Stroke } from "./ink/model.ts";
import type { SlidesHost } from "../editor/host.ts";
import { runPreflight } from "../editor/preflight/preflight.ts";
import type { EditorSession } from "../editor/session/session.ts";
import { showDeck } from "./custom-show.ts";
import { type LeftOff, forgetPlace, keepPlace, placeLeft } from "./left-off.ts";
import { readMatte } from "./matte.ts";
import { ShowLog, type ShowReport } from "./show-log.ts";
import { type Presentation, claimShow, openPresentation } from "./open.tsx";
import { openBroadcastPresenter } from "./open-presenter.ts";
import { readControls, readToolbar } from "./options.ts";
import { nothingToShow } from "./plan.ts";
import { showScreen } from "./screen.ts";
import type { ShowScreens } from "./runtime/chrome.js";
import { TalkVoice } from "../voice/talk-voice.ts";
import type { PresentSync } from "./sync.ts";
import { troubleWords } from "./troubles.ts";

export interface PresentOptions {
  /** The slides one at a time (the default), or the whole deck as one page with its notes. */
  view?: "slides" | "scroll";
  /** Also open the presenter's window. */
  presenter?: boolean;
  /** A rehearsal: the presenter's window is opened and starts timing the talk. Nothing advances by itself. */
  rehearse?: boolean;
  /** In the window as it is, without filling the screen: for a call where one window is shared. */
  windowed?: boolean;
  /** The id of one of the deck's custom shows: only its slides are played, in its order. The whole deck when left out. */
  show?: string;
  /** Given what was drawn, by slide, when the show is over and its window is the editor's again. */
  onInk?: (drawn: ReadonlyMap<string, readonly Stroke[]>) => void;
}

/** Says something to the person presenting; `afterwards` (true when left out) also where there is no window for them, once the show is over. */
type Tell = (note: string, afterwards?: boolean) => void;

/** Where a show begins: the place of a slide among the deck's, the steps of it that are up, and the talk it goes on with, if one was cut off. */
interface Start {
  index: number;
  step: number;
  left: LeftOff | null;
}

const GOES_ON = "The show was cut off, so it goes on here. Home goes to the first slide.";

/** What the show can do about screens while it runs; none where the host cannot move a show. */
export function showScreens(host: SlidesHost): ShowScreens | undefined {
  const screens = host.screens;
  if (!screens?.swap || !screens.moveTo || !screens.list) return undefined;
  const { list, swap, moveTo, identify } = screens;
  return {
    list: () => list.call(screens),
    swap: () => void swap.call(screens),
    moveTo: (label) => void moveTo.call(screens, label),
    ...(identify ? { identify: () => void identify.call(screens) } : {}),
  };
}

export async function presentDeck(session: EditorSession, host: SlidesHost, from: "start" | "current", options: PresentOptions = {}): Promise<void> {
  // A custom show plays a deck of just its slides: everything after this sees the short deck.
  const deck = showDeck(session.deck, options.show);
  const nothing = nothingToShow(deck);
  if (nothing !== null) {
    host.notify?.(nothing);
    return;
  }
  const placeOf = (id: string | null): number => Math.max(0, deck.slides.findIndex((slide) => slide.id === id));
  // A talk that was cut off goes on where the audience was. A slide that was chosen to begin at is still the one it begins at, and a run-through is a new one.
  const left = options.rehearse || options.view === "scroll" ? null : placeLeft(deck);
  const start = from === "current" ? placeOf(session.state.slideId) : left ? placeOf(left.slide) : 0;
  // One talk at a time: asking again must not make the host get ready (and hold the window) for a show that never opens.
  const release = claimShow();
  if (!release) return;
  let tell: Tell;
  try {
    // The editor is on the last slide shown when the show is over, wherever it began.
    tell = await openShow(deck, host, { index: start, step: from === "start" ? (left?.step ?? 0) : 0, left }, options, (slide) => session.goTo(slide));
    if (left && from === "start" && (start > 0 || left.step > 0)) tell(GOES_ON, false);
  } finally {
    release();
  }
  // Looked over once the show is up, so that nothing stands between the person and the audience: a picture that is gone is said to the
  // person presenting. A check that cannot be made says nothing.
  void runPreflight(session, host, "present", { lint: false }).then(
    ({ errors, warnings }) => {
      const words = troubleWords([...errors, ...warnings], deck);
      if (words !== null) tell(words);
    },
    () => {},
  );
}

/** Gives the host the questions of a show. They wait here for the next one when it cannot keep them. */
async function handOn(host: SlidesHost, report: ShowReport, log: ShowLog): Promise<void> {
  if (!host.showEnded) return;
  try {
    await host.showEnded(report);
    log.forget();
  } catch (error) {
    host.notify?.(`The questions could not be written to a page: ${error instanceof Error ? error.message : String(error)}. They are kept, and tried again after the next show.`, "failed");
  }
}

/**
 * Has the host get ready, then opens the show; when it cannot be opened the host is given everything back. `onLeft` is told the last slide
 * shown. Gives what says something to the person presenting: in their window, or, where there is none, through the host (which keeps what it
 * is told until the show is over).
 */
async function openShow(deck: Deck, host: SlidesHost, from: Start, options: PresentOptions, onLeft: (slide: string) => void): Promise<Tell> {
  const imageUrl = (path: string): string | undefined => host.imageUrl(path);
  const moving = showScreens(host);
  const finished = await host.willPresent?.(deck);
  let link: PresentSync | null = null;
  let presentation: Presentation | null = null;
  // The screen is the host's to fill; the show ends with it when the person leaves full screen some other way.
  // A show in a window leaves the screen as it is, and is not over when a call takes the window out of full screen.
  const screen = options.windowed ? null : showScreen(host.fillScreen?.bind(host), () => presentation?.close(), host.toggleFullScreen?.bind(host));
  const log = new ShowLog(deck.id);

  // The presenter's window: opened on the host's terms, else as a browser window. The S key asks for it too, once the presentation is up:
  // a window that is open already is brought to the front, one that has gone is opened again and joins in where the talk is.
  let opening = false;
  const openLink = async (): Promise<void> => {
    if (opening) return;
    opening = true;
    try {
      if (link) {
        if (!link.front || (await link.front()) || closed) return;
        closeLink();
        presentation?.update({ sync: null });
      }
      const made = host.openPresenter ? await host.openPresenter() : openBroadcastPresenter();
      if (!made) {
        host.notify?.("The presenter view could not be opened. Allow this page to open a window and try again.", "failed");
        return;
      }
      // The show may have ended while the window was opening.
      if (closed) {
        made.close();
        return;
      }
      link = made;
      // The window was closed: the link is let go, and the S key opens a window again.
      const stop = made.subscribe((message) => {
        if (message.type !== "bye" || link !== made) return;
        stop();
        link = null;
        made.close();
        presentation?.update({ sync: null });
      });
      presentation?.update({ sync: made });
    } finally {
      opening = false;
    }
  };

  const closeLink = (): void => {
    const held = link;
    link = null;
    held?.close();
  };
  let closed = false;
  // In the presenter's window (one that opens later has it too), or, where there is none, through the host, which keeps it until the show is over.
  const tell: Tell = (note, afterwards = true) => {
    presentation?.update({ note });
    if (!link && afterwards) host.notify?.(note);
  };
  // When the talk began: kept with its place, so that one that is cut off goes on with the clock it had.
  const since = from.left?.since ?? Date.now();
  // The microphone is opened only when the person switches it on in the presenter's window.
  const voice = options.rehearse && host.voice ? new TalkVoice(host.voice, deck.id) : null;
  let drawn: Parameters<NonNullable<PresentOptions["onInk"]>>[0] | null = null;

  try {
    // The screen first: with two displays the host moves this window to the external one, and the presenter's window is then placed
    // on the display that is left.
    await screen?.enter();
    if ((options.presenter === true || options.rehearse === true) && options.view !== "scroll") await openLink();

    presentation = openPresentation({
      deck,
      start: from.index,
      step: from.step,
      since,
      imageUrl,
      sync: link,
      // What the person chose in the slideshow options: the colour round a slide on a screen of another shape, and the arrows.
      matte: readMatte(),
      controls: readControls(),
      toolbar: readToolbar(),
      ...(moving && !options.windowed ? { screens: moving } : {}),
      // A custom show may go straight on to another, and ends on its last slide.
      ...(options.show ? { endScreen: false } : {}),
      onSlide: (slide) => log.onSlide(slide),
      ...(options.rehearse || options.view === "scroll" ? {} : { onPlace: (slide: string | null, step: number) => (slide === null ? forgetPlace() : keepPlace(deck.id, { slide, step, since })) }),
      onQuestion: (text, slide) => {
        log.ask(text, slide);
      },
      onInk: (left) => {
        drawn = left;
      },
      ...(options.view ? { view: options.view } : {}),
      ...(options.rehearse ? { rehearse: true } : {}),
      ...(voice ? { voice } : {}),
      onPresenter: () => void openLink(),
      // The host's own pages: the ones a deck embeds are read through it, and a link to one opens its panel.
      pages: host,
      animations: host.animations,
      onTrouble: (words) => tell(words),
      ...(screen ? { fullscreen: screen.toggle } : {}),
      onClosed: (slide) => {
        closed = true;
        forgetPlace();
        void voice?.end();
        finished?.();
        screen?.release();
        link?.post({ type: "bye" });
        closeLink();
        if (slide !== null) onLeft(slide);
        const report = log.report(deck);
        if (report) void handOn(host, report, log);
        if (drawn) options.onInk?.(drawn);
        // A talk that was given, not tried out or read as a page.
        if (!options.rehearse && options.view !== "scroll") host.keep?.presented?.(Date.now() - since);
      },
    });
  } catch (error) {
    // Nothing opened: the host is told the show is over and the screen goes back, whatever failed.
    closed = true;
    finished?.();
    screen?.release();
    closeLink();
    throw error;
  }
  return tell;
}
