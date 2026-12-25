// Puts a presentation over the whole window: in a root of its own, on the page's body, so that what the editor underneath
// does with keys never sees them, and the editor is made inert (no focus, no clicks) until the presentation ends.

import type { Deck } from "@kasten-slides/wasm";
import { createRoot } from "react-dom/client";

import { editorOf, giveFocusBack, lastEditorRoot } from "../editor/focus/home.ts";
import { leaveCopy } from "../editor/motion.ts";
import type { ImageUrl } from "../render/index.ts";
import { Boundary } from "../render/Boundary.tsx";
import type { Matte } from "./matte.ts";
import { PresentMode, type PresentModeProps } from "./PresentMode.tsx";
import { ShowStopped } from "./Stopped.tsx";
import type { PresentSync } from "./sync.ts";

export interface PresentRequest {
  deck: Deck;
  /** Where to begin: the place of a slide among the deck's slides. */
  start: number;
  /** How many of that slide's steps are up already; none when left out. */
  step?: number;
  /** When the talk began, for one that goes on after it was cut off; now when left out. */
  since?: number;
  imageUrl: ImageUrl;
  view?: "slides" | "scroll";
  /** The colour round the slide on a screen of another shape (black when left out). */
  matte?: Matte;
  /** Whether the arrows and the progress bar show (off when left out). */
  controls?: boolean;
  /** Whether the mouse toolbar shows at the bottom left while the pointer moves (off when left out). */
  toolbar?: boolean;
  /** The calm last screen after the last slide; on when left out. */
  endScreen?: boolean;
  /** Keeps a question from the audience, with the slide it was asked at. */
  onQuestion?: (text: string, slide: string | null) => void;
  /** Called with each slide that comes on the screen. */
  onSlide?: (slide: string) => void;
  /** Called with each slide and step the audience is taken to, and with null when they see the end of the talk. */
  onPlace?: (slide: string | null, step: number) => void;
  /** The displays the show may be on (the toolbar's screen menu). */
  screens?: PresentModeProps["screens"];
  /** The link to a presenter's window that is already open. */
  sync?: PresentSync | null;
  /** What the S key does. */
  onPresenter?: () => void;
  /** The talk is a rehearsal: the presenter's window starts timing it. */
  rehearse?: boolean;
  /** Records what is said in a rehearsal. */
  voice?: PresentModeProps["voice"];
  /** Something for the person presenting to know, shown in the presenter's window alone. */
  note?: string | null;
  /** What the F key does; the page's own full screen when left out. */
  fullscreen?: () => void;
  /** What the host gives the slides to do with its own pages (a presentation's links to them, and the pages a deck embeds). */
  pages?: PresentModeProps["pages"];
  /** What the living animations of the deck are opened with. */
  animations?: PresentModeProps["animations"];
  /** Something went wrong that only the person presenting should hear of. */
  onTrouble?: PresentModeProps["onTrouble"];
  /** Given what was drawn in the show, by slide, before `onClosed`. */
  onInk?: PresentModeProps["onInk"];
  /** Called once the presentation has closed, with the id of the last slide it showed (null when it showed none). */
  onClosed?: (slide: string | null) => void;
}

/** A presentation that is open. */
export interface Presentation {
  close(): void;
  /** Changes what it was opened with (the link to a presenter's window that has opened since, say). */
  update(changes: Partial<PresentRequest>): void;
}

let current: Presentation | null = null;
/** A presentation is on its way: what shows it is getting ready. */
let starting = false;

/** Whether a presentation is open, or on its way. */
export const presenting = (): boolean => current !== null || starting;

/**
 * Takes the window for a presentation that is about to open, and gives what lets go of it once it is open or came to nothing. Null when
 * one is open or on its way already. Between the press and the show the host gets ready (its web views step aside, the screen is
 * filled), which takes a moment: a second press in that moment would have it hold all of that twice and give it back once.
 */
export function claimShow(): (() => void) | null {
  if (presenting()) return null;
  starting = true;
  return () => {
    starting = false;
  };
}

/** Opens a presentation over the window. Only one is open at a time: asking for another gives the one open. */
export function openPresentation(request: PresentRequest): Presentation {
  if (current) return current;
  // Where the keys were: the page loses its focus when it is made inert, and is given it back when the presentation ends.
  const returnTo = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  const host = document.createElement("div");
  host.className = "ks-show-root";
  document.body.append(host);
  const held = [...document.body.children].filter((node): node is HTMLElement => node instanceof HTMLElement && node !== host && !node.inert);
  for (const node of held) node.inert = true;
  const root = createRoot(host);
  let props = request;
  let closed = false;
  // When the talk began: the presenter's window keeps its timer and its run-through by it.
  const since = request.since ?? Date.now();
  // The slide on the screen, so that a show that threw is taken up again where it was, and what is under the show can go to it at the end.
  let slide: string | null = null;
  const onSlide = (id: string): void => {
    slide = id;
    props.onSlide?.(id);
  };
  const draw = () => {
    const { onClosed: _closed, onSlide: _told, ...shown } = props;
    // The page under the show is inert: without a boundary a show that throws would leave an empty window that takes no key.
    root.render(
      <Boundary
        fallback={(error, again) => (
          <ShowStopped
            error={error}
            onExit={close}
            onAgain={(by) => {
              const at = props.deck.slides.findIndex((one) => one.id === slide);
              made.update({ start: (at < 0 ? props.start : at) + by, step: 0 });
              again();
            }}
          />
        )}
      >
        <PresentMode {...shown} since={since} onExit={close} onSlide={onSlide} />
      </Boundary>,
    );
  };
  function close(): void {
    if (closed) return;
    closed = true;
    current = null;
    const filled = Boolean(document.fullscreenElement);
    if (filled) void document.exitFullscreen().catch(() => {});
    // Not while a component is handling the click or the key that closed it.
    queueMicrotask(() => {
      // The last slide fades from over the editor, which has the keys already. Not out of full screen: the window changes its size there.
      if (!filled) leaveCopy(host, document.body);
      root.unmount();
      host.remove();
      for (const node of held) node.inert = false;
      // Where the keys were; and when that place is gone (a menu row the show was started from) the editor's home, not the page.
      giveFocusBack(returnTo, editorOf(returnTo) ?? lastEditorRoot());
      props.onClosed?.(slide);
    });
  }
  const made: Presentation = {
    close,
    update(changes) {
      if (closed) return;
      props = { ...props, ...changes };
      draw();
    },
  };
  current = made;
  draw();
  return made;
}
