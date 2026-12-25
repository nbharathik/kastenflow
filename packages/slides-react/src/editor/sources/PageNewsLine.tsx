import type { Deck, Element } from "@kasten-slides/wasm";
import { type JSX, useEffect, useRef, useState } from "react";

import { editorOf, focusHome } from "../focus/home.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
import { useEditorValue } from "../useEditor.ts";
import { useUiState } from "../useUi.ts";
import type { PageNews } from "./news.ts";
import "./page-news.css";

/** Runs `job` when the editor has nothing to draw; answers with what takes it back. */
function whenIdle(job: () => void): () => void {
  if (typeof requestIdleCallback === "function") {
    const id = requestIdleCallback(job, { timeout: 5000 });
    return () => cancelIdleCallback(id);
  }
  const timer = setTimeout(job, 600);
  return () => clearTimeout(timer);
}

/** How the slides stood with their pages when each was last made: it changes with an update and with its undo, and not with other work. */
const madeFrom = (deck: Deck): string => {
  const marks: string[] = [];
  const walk = (elements: readonly Element[]): void => {
    for (const element of elements) {
      if (element.source?.hash) marks.push(`${element.id} ${element.source.hash}`);
      if (element.type === "group") walk(element.children);
    }
  };
  for (const slide of deck.slides) {
    if (slide.talk) marks.push(`${slide.id} ${JSON.stringify(slide.talk)}`);
    walk(slide.elements);
  }
  return marks.join("|");
};

const known = new WeakMap<Deck, string>();
/** Worked out once for each state of the deck: it is asked for at every change of the editor. */
function marksOf(deck: Deck): string {
  let marks = known.get(deck);
  if (marks === undefined) known.set(deck, (marks = madeFrom(deck)));
  return marks;
}

/**
 * A quiet line in the top bar when the pages the slides were made from have changed since: how many slides are older, a way to the review, and
 * a cross that puts it away until a page changes again. It looks once the deck is drawn, and again after a review or an update; it changes nothing.
 */
export function PageNewsLine({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element | null {
  const { dialog } = useUiState(ui);
  const reviewing = dialog === "review-sources" || dialog === "chart-changes";
  const made = useEditorValue(session, (state) => marksOf(state.deck));
  const [news, setNews] = useState<PageNews | null>(null);
  const box = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (reviewing || !session.host.readPage) return;
    let live = true;
    const cancel = whenIdle(() => {
      import("./news.ts")
        .then(({ pageNews }) => pageNews(session))
        .then(
          (found) => live && setNews(found),
          // A page that cannot be read now is looked at when the deck is opened again; the review says why when it is asked.
          () => {},
        );
    });
    return () => {
      live = false;
      cancel();
    };
  }, [session, reviewing, made]);

  const review = ({ chart }: PageNews): void => {
    if (!chart) return ui.openDialog("review-sources");
    session.goTo(chart.slide);
    session.select([chart.id]);
    ui.openDialog("chart-changes");
  };

  const close = async (): Promise<void> => {
    if (!news) return;
    focusHome(editorOf(box.current));
    setNews(null);
    (await import("./news.ts")).closeNews(session, news);
  };

  return (
    <>
      <span className="ks-canvas-live" aria-live="polite">
        {news ? `${news.text}.` : ""}
      </span>
      {news ? (
        <span ref={box} className="ks-page-news" title={news.text}>
          <span className="ks-page-news-words" aria-hidden="true">
            {news.text}
          </span>
          <span className="ks-page-news-brief" aria-hidden="true">
            {news.chart ? "Numbers changed" : "Page changed"}
          </span>
          <button type="button" className="ks-btn ks-page-news-review" aria-label={`${news.text}. Review`} onClick={() => review(news)}>
            Review
          </button>
          <IconButton icon="x" label={news.chart ? "Close until the numbers change again" : "Close until the page changes again"} onClick={() => void close()} />
        </span>
      ) : null}
    </>
  );
}
