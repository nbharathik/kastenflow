// The presenter's window as a page: it asks the audience's window for the deck, shows the presenter's view of it, and passes on
// every move it makes, while following the moves the audience's window makes. It keeps in touch: the show says it is there every
// couple of seconds. When it says goodbye the window goes back to waiting for a show and asks again; when it goes quiet the slide, the
// notes and the timer stay, with a line that says so.

import { setMathCommands } from "@kasten-slides/animation/maths";
import type { Deck } from "@kasten-slides/wasm";
import { type JSX, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { Boundary } from "../render/Boundary.tsx";
import { useEngine } from "../render/engine.ts";
import { animationFiles } from "../animation/find.ts";
import { readStillWith } from "../render/animation-still.ts";
import type { AnimationLink } from "./animation/channel.ts";
import { applyPatch } from "./deck-patch.ts";
import type { LaserAt } from "./ink/model.ts";
import { InkStore } from "./ink/store.ts";
import { keptTalk } from "./kept-talk.ts";
import { createMediaLink } from "./media.ts";
import type { Mirror } from "./mirror.ts";
import type { NotePageWord } from "./note-page.ts";
import { NotePages } from "./notes.tsx";
import { type Position, type RevealState, fromState, planOf, toState } from "./plan.ts";
import type { Presenter as PresenterView } from "./Presenter.tsx";
import { type RehearsalStore, localRehearsals } from "./rehearsal-store.ts";
import type { VoiceAsk, VoiceNow } from "../voice/talk-voice.ts";
import type { ShowLook } from "./show-look.ts";
import { CloseButton, PresenterStopped, Stopped, Waiting } from "./Stopped.tsx";
import type { PresentSync } from "./sync.ts";
import "./presenter.css";

/** The name in the address of the presenter's window: the page is opened with `?presenter=<what joins the two windows>`. */
export const PRESENTER_PARAM = "presenter";

/** What joins the two windows, when the address says this is the presenter's window; null otherwise. */
export function presenterOf(search: string): string | null {
  const value = new URLSearchParams(search).get(PRESENTER_PARAM);
  return value !== null && value !== "" ? value : null;
}

/** How long the show may say nothing before the window says that it is not answering (it beats every 2 s). */
export const SILENCE_MS = 5000;

const NotePage = lazy(async () => ({ default: (await import("./NotePage.tsx")).NotePage }));
// The view of a talk is fetched beside the window rather than before it: the window asks for the talk at once, and the view is there by the
// time the engine is.
let Presenter: typeof PresenterView | null = null;
let coming: Promise<void> | null = null;
/** Fetches the view, once; a fetch that failed is tried again by the next window. */
export const loadView = (): Promise<void> =>
  (coming ??= import("./Presenter.tsx").then(
    (it) => {
      Presenter = it.Presenter;
    },
    (error: unknown) => {
      coming = null;
      throw error;
    },
  ));

/** Whether the view is there. What went wrong with fetching it is thrown, for the window to say (`Boundary`). */
function useView(): boolean {
  const [failed, setFailed] = useState<{ error: unknown } | null>(null);
  const [there, setThere] = useState(Presenter !== null);
  useEffect(() => {
    if (there) return;
    let live = true;
    loadView().then(
      () => live && setThere(true),
      (error: unknown) => live && setFailed({ error }),
    );
    return () => {
      live = false;
    };
  }, [there]);
  if (failed) throw failed.error;
  return there;
}

/** How often a window with no show asks for one. */
const ASK_MS = 1500;

interface Talk {
  deck: Deck;
  images: Record<string, string>;
  since: number;
}

export interface PresenterWindowProps {
  sync: PresentSync;
  /** Closes the window, where the page can (a button appears when it is given). */
  onClose?: () => void;
  /** The show's window can change screens (the desktop app): a "Swap screens" button appears. */
  swapScreens?: boolean;
  /** Where rehearsals are kept; the page's own storage when left out. */
  rehearsals?: RehearsalStore;
}

/** The presenter's window. Whatever throws in it leaves a window that says so and can be tried again or closed, and the show goes on. */
export function PresenterWindow(props: PresenterWindowProps): JSX.Element {
  return (
    <Boundary
      fallback={(error, again) => (
        <Stopped title="The presenter view ran into a problem. The show goes on." error={error}>
          <button type="button" className="ks-pv-button is-primary" onClick={again}>
            Try again
          </button>
          <CloseButton onClose={props.onClose} />
        </Stopped>
      )}
    >
      <PresenterPage {...props} />
    </Boundary>
  );
}

function PresenterPage({ sync, onClose, swapScreens, rehearsals }: PresenterWindowProps): JSX.Element {
  // This window is a page of its own, so nothing has loaded what code, charts and their like are drawn with: asked for at once, and the talk
  // is drawn when it is there. Should it not load, the talk is drawn without it.
  const engine = useEngine(true);
  const view = useView();
  const [talk, setTalk] = useState<Talk | null>(null);
  // The talk as it is now, for an edit that arrives before the window has drawn the last one.
  const held = useRef<Talk | null>(null);
  const put = useCallback((next: Talk | null) => {
    held.current = next;
    setTalk(next);
  }, []);
  // The ink and the videos of this window, told to the show through the link (which is the same for the life of the window). The
  // videos here play without sound: the show's window has it.
  const link = useRef(sync);
  link.current = sync;
  const [ink] = useState(() => new InkStore({ ink: (event) => link.current.post({ type: "ink", ink: event }), laser: (at) => link.current.post({ type: "pointer", at }) }));
  const [media] = useState(() => createMediaLink((event) => link.current.post({ type: "media", media: event }), true));
  // The animations here do what the show's do; their files come from the show.
  // What does it is loaded with the first deck that has one.
  const living = useRef<Promise<AnimationLink> | null>(null);
  const [animations, setAnimations] = useState<AnimationLink>();
  const [state, setState] = useState<RevealState>({ indexh: 0, indexv: 0 });
  const [ended, setEnded] = useState(false);
  // The show's deck is too large for what joins the two windows, so it will not come. It is not asked for again (the show would send
  // all of it each time) until there is another show.
  const [tooLarge, setTooLarge] = useState(false);
  const refused = useRef(false);
  const refuse = useCallback((on: boolean) => {
    refused.current = on;
    setTooLarge(on);
  }, []);
  // Nothing was heard from the show for a while (its page is busy, or was loaded again).
  const [silent, setSilent] = useState(false);
  const missed = useRef(false);
  const quiet = useCallback((on: boolean) => {
    missed.current = on;
    setSilent(on);
  }, []);
  // The picture the show has up large (its element's id).
  const [zoomed, setZoomed] = useState<string | null>(null);
  // The part of the slide that is larger in both windows.
  const [magnified, setMagnified] = useState<LaserAt | null>(null);
  // Goes up when the show's window asks for the line for a question.
  const [asked, setAsked] = useState(0);
  // What the show has to say about the deck, until it is read.
  const [note, setNote] = useState<string | null>(null);
  const read = useRef<string | null>(null);
  // The page of the notes that is open beside the slide: asked of the show, and drawn when its words come.
  const [page, setPage] = useState<NotePageWord | null>(null);
  const openPage = useCallback((path: string, section: string | null) => {
    setPage({ path, section });
    link.current.post({ type: "page", page: { path, section } });
  }, []);
  const closePage = useCallback(() => setPage(null), []);
  const noteRead = useCallback(() => {
    read.current = note;
    setNote(null);
  }, [note]);
  const [rehearse, setRehearse] = useState(false);
  const [voice, setVoice] = useState<VoiceNow | null>(null);
  const askVoice = useCallback((ask: VoiceAsk) => link.current.post({ type: "voice", ask }), []);
  const local = useMemo(() => localRehearsals(), []);
  // The timer and the run-through of this talk, for the window that is loaded again in the middle of it.
  const began = talk?.since;
  const kept = useMemo(() => (began === undefined ? undefined : keptTalk(began)), [began]);
  const rehearsal = useMemo(() => ({ store: rehearsals ?? local, autoStart: rehearse, ...(kept ? { kept } : {}) }), [rehearsals, local, rehearse, kept]);
  const rehearsing = useRef(false);
  rehearsing.current = rehearse;
  const alive = useRef<ReturnType<typeof setTimeout> | null>(null);
  // When the talk it has began; null with none.
  const having = useRef<number | null>(null);

  // The show is gone. A window that was timing a rehearsal keeps its view, so that the run is not lost;
  // any other goes back to waiting for a show.
  const lost = useCallback(() => {
    if (alive.current) clearTimeout(alive.current);
    alive.current = null;
    setZoomed(null);
    setMagnified(null);
    refuse(false);
    quiet(false);
    if (rehearsing.current) {
      setEnded(true);
    } else {
      having.current = null;
      put(null);
      setEnded(false);
    }
    sync.post({ type: "hello" });
  }, [sync, put, refuse, quiet]);

  // The show was heard from: it is there for another while. When it then goes quiet, a window that has a talk keeps it: the notes are needed
  // most when something is wrong with the show, and a page that was only busy goes on where it was. One with no talk asks again.
  const heard = useCallback(
    (deck = false) => {
      if (alive.current) clearTimeout(alive.current);
      alive.current = setTimeout(() => (held.current ? quiet(true) : lost()), SILENCE_MS);
      if (!missed.current) return;
      quiet(false);
      // It may be another show by now, whose deck did not come: the answer says which.
      if (!deck && !refused.current) sync.post({ type: "hello" });
    },
    [lost, quiet, sync],
  );

  // Ask until the audience's window answers: it may not be there yet.
  useEffect(() => {
    const stop = sync.subscribe((message) => {
      if (message.type === "deck") {
        if (message.maths !== undefined) setMathCommands(message.maths);
        heard(true);
        setEnded(false);
        refuse(false);
        // The same talk given again (it was asked for twice) is not drawn again, and does not move the window to where the show was.
        if (having.current !== message.since) {
          having.current = message.since;
          // A new talk is no rehearsal until the show says so (it does, right after its deck).
          rehearsing.current = false;
          setRehearse(false);
          setZoomed(null);
          setMagnified(null);
          setNote(null);
          setPage(null);
          read.current = null;
          // The ink of the talk before goes; what this one has comes right after its deck.
          if (held.current?.since !== message.since) ink.forget();
          setState(message.state);
          put({ deck: message.deck, images: message.images, since: message.since });
        }
      } else if (message.type === "state") {
        heard();
        setState(message.state);
      } else if (message.type === "edit") {
        heard();
        const now = held.current;
        if (!now || now.since !== message.since) return;
        const deck = applyPatch(now.deck, message.patch);
        if (deck) put({ ...now, deck, images: message.patch.images ?? now.images });
        else {
          // Out of step with the show (a patch for slides this window never had): ask for the whole deck again.
          having.current = null;
          sync.post({ type: "hello" });
        }
      } else if (message.type === "media") {
        heard();
        media.receive(message.media);
      } else if (message.type === "animation") {
        heard();
        void living.current?.then((it) => it.receive(message.word), () => {});
      } else if (message.type === "ink") {
        heard();
        ink.receive(message.ink);
      } else if (message.type === "pointer") {
        heard();
        ink.receiveLaser(message.at);
      } else if (message.type === "zoom") {
        heard();
        setZoomed(message.element);
      } else if (message.type === "magnify") {
        heard();
        setMagnified(message.at);
      } else if (message.type === "question") {
        heard();
        setAsked((times) => times + 1);
      } else if (message.type === "beat") {
        heard();
        setEnded(false);
        // A show that is there and has not given its deck (the window was reloaded, or the deck went astray): ask for it.
        if (having.current === null && !refused.current) sync.post({ type: "hello" });
      } else if (message.type === "toolarge") {
        // A window that has a talk goes on with the one it has.
        heard();
        refuse(true);
      } else if (message.type === "note") {
        heard();
        // The show says it with every deck: one that was read is not put up again.
        if (read.current !== message.text) setNote(message.text);
      } else if (message.type === "page") {
        heard();
        const came = message.page;
        setPage((asked) => (asked && came.markdown !== undefined && asked.path === came.path && asked.section === came.section ? came : asked));
      } else if (message.type === "voice") {
        if (message.now) setVoice(message.now);
      } else if (message.type === "rehearse") {
        heard();
        rehearsing.current = true;
        setRehearse(true);
      } else if (message.type === "bye") {
        lost();
      }
    });
    sync.post({ type: "hello" });
    return () => {
      stop();
      if (alive.current) clearTimeout(alive.current);
      alive.current = null;
      sync.post({ type: "bye" });
    };
  }, [sync, heard, lost, put, refuse, media, ink]);

  const waiting = (talk === null || ended) && !tooLarge;
  useEffect(() => {
    if (!waiting) return;
    const ask = setInterval(() => sync.post({ type: "hello" }), ASK_MS);
    return () => clearInterval(ask);
  }, [waiting, sync]);

  const plan = useMemo(() => (talk ? planOf(talk.deck) : null), [talk]);
  const images = talk?.images;
  const imageUrl = useCallback((path: string) => images?.[path], [images]);
  // This window has no host to read a file with: the text of an animation's still comes from the show, as the animation does. It is said
  // while the window is drawn, not after: the pictures ask for their stills as soon as they are there.
  useMemo(() => {
    const paths = talk ? animationFiles(talk.deck.slides) : [];
    if (paths.length === 0) return;
    if (!living.current) {
      living.current = import("./animation/channel.ts").then(({ createAnimationLink }) => {
        const made = createAnimationLink({ leads: false, post: (word) => link.current.post({ type: "animation", word }) });
        setAnimations(made);
        return made;
      });
      // Without it the slides show their stills.
      living.current.catch(() => {});
    }
    const coming = living.current;
    for (const path of paths) {
      const url = imageUrl(path);
      if (url) readStillWith(url, () => coming.then((it) => it.text(path)));
    }
  }, [talk, imageUrl]);

  // `paused` puts the black screen up, or brings the slide back from under a black or a white one; left out, either stays as it is.
  const go = useCallback(
    (position: Position, paused?: boolean) => {
      if (!plan) return;
      const next: RevealState = { ...toState(plan, position), paused: paused ?? state.paused ?? false, white: paused === undefined ? (state.white ?? false) : false, overview: state.overview ?? false };
      setState(next);
      sync.post({ type: "state", state: next });
    },
    [plan, state.paused, state.white, state.overview, sync],
  );
  const end = useCallback(() => sync.post({ type: "end" }), [sync]);
  const swap = useCallback(() => sync.post({ type: "screen", target: "swap" }), [sync]);
  const look = useCallback((asked: ShowLook) => {
    // The show says where it is once the white screen is up or down there; here it is known at once.
    const { white, ended: over } = asked;
    if (over !== undefined) setState((now) => ({ ...now, ended: over }));
    if (white !== undefined) setState((now) => ({ ...now, white, paused: white ? false : now.paused }));
    sync.post({ type: "look", look: asked });
  }, [sync]);
  const zoom = useCallback((element: string | null) => {
    setZoomed(element);
    sync.post({ type: "zoom", element });
  }, [sync]);
  const magnify = useCallback((at: LaserAt | null) => {
    setMagnified(at);
    sync.post({ type: "magnify", at });
  }, [sync]);
  const question = useCallback((text: string, slide: string | null) => sync.post({ type: "question", text, slide }), [sync]);
  // The pointer is told once when it leaves the slide, not at every move while the pen or laser has it.
  const pointerOff = useRef(true);
  const mirror = useMemo<Mirror>(
    () => ({
      move: (at) => {
        if (at === null && pointerOff.current) return;
        pointerOff.current = at === null;
        sync.post({ type: "cursor", at });
      },
      click: (at) => sync.post({ type: "click", at }),
    }),
    [sync],
  );

  if (!talk || !plan || !view || !Presenter || engine === "loading") return <Waiting tooLarge={tooLarge} onClose={onClose} />;
  const position = fromState(plan, state);
  const paused = state.paused ?? false;
  const white = state.white ?? false;
  return (
    <>
      <Boundary on={[talk.deck, position.h, position.v, position.f]} fallback={(error, again) => <PresenterStopped error={error} again={again} plan={plan} position={position} paused={paused} white={white} onGo={go} onEnd={end} onClose={onClose} />}>
        <NotePages.Provider value={openPage}>
          <Presenter key={talk.since} deck={talk.deck} imageUrl={imageUrl} position={position} paused={paused} white={white} silent={silent && !ended} since={talk.since} onGo={go} onEnd={end} onLook={look} mirror={mirror} zoomed={zoomed} onZoom={zoom} magnified={magnified} onMagnify={magnify} onQuestion={question} asked={asked} last={state.ended === true} over={ended} rehearsal={rehearsal} voice={ended ? null : voice} onVoice={askVoice} {...(kept ? { kept } : {})} page={page?.markdown === undefined ? null : <NotePage page={page} onClose={closePage} />} note={note} onNoteRead={noteRead} ink={ink} media={media.channel} animations={animations} {...(onClose ? { onClose } : {})} {...(swapScreens ? { onSwapScreens: swap } : {})} />
        </NotePages.Provider>
      </Boundary>
      {ended ? (
        <p className="ks-pv-ended" role="status">
          The presentation has ended.
        </p>
      ) : null}
    </>
  );
}
