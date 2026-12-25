// The audience window's side of the link to the presenter's window. The presenter's window is given the deck (and the addresses of its
// pictures) when it comes and when it asks; after that it is told only where the talk is and, a moment after the person stops
// editing, what changed in the deck. The two follow each other, play the same videos together, show each other's laser and ink, and the
// show says every 2 s that it is there.

import { mathCommandsText } from "@kasten-slides/animation/maths";
import { type Deck, referencesVersion, subscribeReferences } from "@kasten-slides/wasm";
import type { RevealApi } from "reveal.js";
import { type MutableRefObject, useEffect, useRef, useSyncExternalStore } from "react";

import type { ImageUrl } from "../render/index.ts";
import type { AnimationLink } from "./animation/channel.ts";
import { PatchMaker } from "./deck-patch.ts";
import type { InkStore } from "./ink/store.ts";
import type { MediaLink } from "./media.ts";
import { clickShow, showPointer, watchZoom, zoomShow, zoomedOn } from "./mirror.ts";
import { BEAT_MS, imagesOf } from "./show-images.ts";
import type { ShowLook } from "./show-look.ts";
import type { ShowScreens } from "./runtime/chrome.js";
import type { OverStore } from "./show-over.ts";
import type { PresentStore } from "./store.ts";
import type { PageAccess } from "../embed/usePageText.ts";
import { answerNotePage } from "./note-page.ts";
import type { PresentSync } from "./sync.ts";
import { withCitationsWritten } from "./written-citations.ts";

/** How long after the last edit the presenter's window is told about it. */
export const EDIT_MS = 250;

export interface ShowSyncInput {
  reveal: RevealApi | null;
  sync: PresentSync | null | undefined;
  deck: Deck;
  imageUrl: ImageUrl;
  rehearse: boolean | undefined;
  /** Something for the person presenting to know, shown in their window alone. */
  note: string | null | undefined;
  /** When the talk began. */
  since: MutableRefObject<number>;
  /** Set while this window is applying the other's position, so that it is not said back. */
  applying: MutableRefObject<boolean>;
  media: MediaLink;
  ink: InkStore;
  animations: AnimationLink;
  over: OverStore;
  /** The presenter's window took down a question. */
  onQuestion(text: string, slide: string | null): void;
  /** The host's pages, for a link in the notes. */
  pages?: Partial<PageAccess> | undefined;
  latest: MutableRefObject<{ onExit(): void; screens?: ShowScreens | undefined; look?: ((look: ShowLook) => void) | undefined; uncover(): boolean; store: PresentStore }>;
}

export function useShowSync({ reveal, sync, deck, imageUrl, rehearse, note, since, applying, media, ink, animations, over, onQuestion, pages, latest }: ShowSyncInput): void {
  const maker = useRef(new PatchMaker());
  // The deck as it is now, for a window that asks for it later.
  const current = useRef({ deck, imageUrl, note, onQuestion, pages });
  current.current = { deck, imageUrl, note, onQuestion, pages };

  // The presenter's window: it gets the deck when it comes and when it asks, and after that only where the talk is.
  useEffect(() => {
    if (!reveal || !sync) return;
    const introduce = () => {
      const { deck: now, imageUrl: urls, note: told } = current.current;
      const shown = withCitationsWritten(now);
      const images = imagesOf(shown, urls);
      maker.current.reset(shown, images);
      sync.post({ type: "deck", deck: shown, images, state: { ...reveal.getState(), white: latest.current.store.getSnapshot().white, ended: over.getSnapshot().ended }, since: since.current, maths: mathCommandsText() });
      // Said with every deck: the presenter's window may open after the talk began, or be loaded again in the middle of it, and then has what
      // it would have had from the start.
      if (rehearse) sync.post({ type: "rehearse" });
      for (const event of ink.known()) sync.post({ type: "ink", ink: event });
      const large = zoomedOn(reveal.getRevealElement());
      if (large !== null) sync.post({ type: "zoom", element: large });
      const { larger } = over.getSnapshot();
      if (larger) sync.post({ type: "magnify", at: larger });
      if (told) sync.post({ type: "note", text: told });
    };
    const beat = setInterval(() => sync.post({ type: "beat" }), BEAT_MS);
    const stop = sync.subscribe((message) => {
      if (message.type === "hello") introduce();
      else if (message.type === "end") latest.current.onExit();
      // The presenter's window asks to change screens: the window moves, this page stays (slide, step and timer are kept).
      else if (message.type === "look") latest.current.look?.(message.look);
      else if (message.type === "screen") {
        const where = latest.current.screens;
        if (message.target === "swap") where?.swap();
        else where?.moveTo(message.target);
      } else if (message.type === "media") media.receive(message.media);
      else if (message.type === "animation") animations.receive(message.word);
      else if (message.type === "ink") ink.receive(message.ink);
      else if (message.type === "pointer") ink.receiveLaser(message.at);
      // The presenter's mouse. The reveal.js element is asked for only when it is used.
      else if (message.type === "cursor") showPointer(reveal.getRevealElement(), message.at);
      // A click there while the screen is black or white brings the slide back, as one here does.
      else if (message.type === "click") {
        if (!latest.current.uncover()) clickShow(reveal.getRevealElement(), message.at);
      }
      else if (message.type === "zoom") zoomShow(reveal.getRevealElement(), message.element);
      else if (message.type === "magnify") over.setLarger(message.at, true);
      else if (message.type === "question") {
        if (message.text !== undefined) current.current.onQuestion(message.text, message.slide ?? null);
      } else if (message.type === "page") {
        if (message.page.markdown === undefined) void answerNotePage(current.current.pages, message.page).then((page) => sync.post({ type: "page", page }));
      } else if (message.type === "bye") showPointer(reveal.getRevealElement(), null);
      else if (message.type === "state") {
        applying.current = true;
        try {
          // reveal.js takes a state with any part left out; its typing says every part is there. The white screen is the show's own.
          reveal.setState(message.state as unknown as Parameters<RevealApi["setState"]>[0]);
          if (message.state.ended === false) over.setEnded(false);
          if (message.state.white !== undefined) latest.current.look?.({ white: message.state.white });
        } finally {
          applying.current = false;
        }
      }
    });
    // A picture shown large here is shown large in the presenter's view too.
    const unwatch = watchZoom(reveal.getRevealElement(), (element) => sync.post({ type: "zoom", element }));
    introduce();
    return () => {
      clearInterval(beat);
      unwatch();
      stop();
    };
  }, [reveal, sync, rehearse, since, applying, media, ink, animations, over, latest]);

  useEffect(() => {
    if (reveal && sync && note) sync.post({ type: "note", text: note });
  }, [reveal, sync, note]);

  // An edit of the deck, or of the bibliography its citations are written from, reaches the presenter's window a moment after the person
  // stops, and only what changed in it.
  const references = useSyncExternalStore(subscribeReferences, referencesVersion, referencesVersion);
  useEffect(() => {
    if (!reveal || !sync) return;
    const timer = setTimeout(() => {
      const shown = withCitationsWritten(deck);
      const patch = maker.current.make(shown, imagesOf(shown, imageUrl));
      if (patch) sync.post({ type: "edit", since: since.current, patch });
    }, EDIT_MS);
    return () => clearTimeout(timer);
  }, [reveal, sync, deck, imageUrl, since, references]);
}
