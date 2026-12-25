// What the slide says to a person who cannot see it: which slide is shown now, what came or went on it, and where the arrow keys have put a thing. Each is said
// once, after the keys pause, so paging through the deck or holding an arrow is not a stream of words.

import { type JSX, useEffect, useRef, useState } from "react";

import { slideName } from "../filmstrip/slide-name.ts";
import type { EditorSession } from "../session/session.ts";
import { useEditorValue } from "../useEditor.ts";
import { useNews } from "../../use-kept.ts";
import { changedLine, movedLine } from "./announce.ts";

/** How long the keys rest before the slide shown is said, and before the place of a thing is. */
export const SLIDE_PAUSE = 200;
export const MOVE_PAUSE = 700;

/** The list of slides says the slide it goes to itself; with the focus there, saying it here would be twice. */
const LIST = ".ks-fs-list";

/** Sits in the slide's area (it listens to the keys there) and holds the words for a screen reader. */
export function SlideVoice({ session }: { session: EditorSession }): JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const [said, setSaid] = useState("");
  const shown = useEditorValue(session, (state) => state.slideId);

  const first = useRef(true);
  const news = useNews();
  useEffect(() => {
    // The slide the editor opens on is what the person asked for; from then on a change is told.
    const opening = first.current;
    first.current = false;
    if (!news(shown) || opening) return;
    // The same words twice (there and back again) are only read out when there was nothing between.
    setSaid("");
    const timer = setTimeout(() => {
      if (document.activeElement?.closest(LIST)) return;
      const { slides } = session.state.deck;
      const at = slides.findIndex((slide) => slide.id === shown);
      if (at >= 0) setSaid(slideName(slides[at]!, at));
    }, SLIDE_PAUSE);
    return () => clearTimeout(timer);
  }, [session, shown, news]);

  const slide = useEditorValue(session, (state) => state.deck.slides.find(({ id }) => id === state.slideId));
  const drawn = useRef(slide);
  useEffect(() => {
    const before = drawn.current;
    drawn.current = slide;
    if (!before || !slide || before.id !== slide.id) return;
    const line = changedLine(before.elements, slide.elements);
    if (line === "") return;
    setSaid("");
    const timer = setTimeout(() => setSaid(line), SLIDE_PAUSE);
    return () => clearTimeout(timer);
  }, [slide]);

  useEffect(() => {
    const stage = root.current?.closest<HTMLElement>(".ks-stage");
    if (!stage) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let before: { key: string; line: string } | null = null;
    const now = () => {
      const { selection, slideId } = session.state;
      const things = session.scope.filter((element) => selection.includes(element.id));
      return { key: `${slideId}/${selection.join("/")}`, line: movedLine(things, (element) => session.elements.boxOf(element)) };
    };
    const onKey = (event: KeyboardEvent) => {
      if (!event.key.startsWith("Arrow") || session.state.editing !== null || session.state.selection.length === 0) return;
      const start = now();
      // One stretch of nudging is told from where it began.
      if (before?.key !== start.key) before = start;
      clearTimeout(timer);
      timer = setTimeout(() => {
        const [was, is] = [before, now()];
        before = null;
        if (was && is.line !== "" && was.key === is.key && was.line !== is.line) setSaid(is.line);
      }, MOVE_PAUSE);
    };
    stage.addEventListener("keydown", onKey);
    return () => {
      stage.removeEventListener("keydown", onKey);
      clearTimeout(timer);
    };
  }, [session]);

  return (
    <div ref={root} className="ks-canvas-live" aria-live="polite">
      {said}
    </div>
  );
}
