// The slides of the page as it is being written. A letter typed asks the editor for its words with the next frame, the page is read into
// slides, and only a slide that says something else is made again.

import { type Deck, talkPlan, type TalkMaker } from "@kasten-slides/wasm";
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";

import type { PageEditorHandle } from "../pages/editor/PageEditor";
import type { BodyStore } from "../workspace/page/use-page-editor";
import type { TalkPlace } from "./place";
import { readSizes, sizesIn, sizesMark } from "./pictures";
import { reconcile, restAfter, type Shown, SlideCache, slideAt } from "./plan";

export interface TalkSlides {
  /** A deck without slides: the theme and the size they are drawn with. Null until there are any. */
  deck: Deck | null;
  slides: readonly Shown[];
  /** The key of the slide the caret is in. */
  current: number | null;
}

const NONE: TalkSlides = { deck: null, slides: [], current: null };

interface Options {
  maker: TalkMaker | null;
  body: BodyStore;
  title: string;
  editor: RefObject<PageEditorHandle | null>;
  place: TalkPlace;
  /** Counts the times the editor became ready. */
  ready: number;
}

export function useTalkSlides({ maker, body, title, editor, place, ready }: Options): { talk: TalkSlides; problem: string | null; sync: () => void } {
  const [talk, setTalk] = useState(NONE);
  const [problem, setProblem] = useState<string | null>(null);
  const [sizes, setSizes] = useState(0);
  const last = useRef(NONE);
  const keys = useRef(0);
  /** How long the last reading took. */
  const took = useRef(0);
  /** Reading the page has the editor hand over its words, which is no news from outside. */
  const reading = useRef(false);
  const made = useMemo(() => {
    if (!maker) return null;
    return { deck: maker.deck(""), cache: new SlideCache((missing) => maker.slides(missing, sizesIn(missing))) };
  }, [maker]);
  /** The title as it is typed, for a reading that is on its way. */
  const words = useRef(title);
  words.current = title;

  const show = useCallback((next: TalkSlides) => {
    last.current = next;
    setTalk(next);
  }, []);

  /** Reads the page now, with the last letters typed. */
  const sync = useCallback(() => {
    if (!made) return;
    const from = performance.now();
    reading.current = true;
    try {
      editor.current?.flush();
      const plan = talkPlan(body.get(), words.current);
      const slides = reconcile(last.current.slides, plan, made.cache.slides(plan, sizesMark), () => ++keys.current);
      const current = slides[slideAt(plan, place.spot())]?.key ?? null;
      const was = last.current;
      const same = was.deck === made.deck && was.current === current && was.slides.length === slides.length && was.slides.every((one, i) => one === slides[i]);
      if (!same) show({ deck: made.deck, slides, current });
      setProblem(null);
      void readSizes(plan)?.then(() => setSizes((n) => n + 1));
    } catch (err) {
      setProblem(err instanceof Error ? err.message : String(err));
    }
    reading.current = false;
    took.current = performance.now() - from;
  }, [made, body, editor, place, show]);

  // What the page says from outside the editor's typing: it opened, its title, its theme, a change on disk, the size of a picture.
  useEffect(() => {
    sync();
  }, [sync, title, ready, sizes]);

  useEffect(() => {
    const page = editor.current?.talk();
    if (!page) return;
    let frame = 0;
    let rest: ReturnType<typeof setTimeout> | undefined;
    let waiting = false;
    const read = () => {
      waiting = false;
      sync();
    };
    // Once for all the letters of a frame, and less often in a page that takes long to read.
    const soon = () => {
      if (waiting || reading.current) return;
      waiting = true;
      const pause = restAfter(took.current);
      if (pause === 0) frame = requestAnimationFrame(read);
      else rest = setTimeout(read, pause);
    };
    const stopEdits = page.onEdit(soon);
    const stopBody = body.subscribe(soon);
    const stopSpot = place.listen((spot) => {
      // The slides of the words just typed are on their way, and bring the place along.
      if (waiting) return;
      const { slides } = last.current;
      const current = slides[slideAt(slides.map((one) => one.plan), spot)]?.key ?? null;
      if (current !== last.current.current) show({ ...last.current, current });
    });
    return () => {
      stopEdits();
      stopBody();
      stopSpot();
      cancelAnimationFrame(frame);
      clearTimeout(rest);
    };
  }, [editor, place, ready, body, sync, show]);

  return { talk, problem, sync };
}
