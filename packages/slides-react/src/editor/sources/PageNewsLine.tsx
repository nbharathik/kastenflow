import { type JSX, useEffect, useRef, useState } from "react";

import { editorOf, focusHome } from "../focus/home.ts";
import type { EditorSession } from "../session/session.ts";
import type { EditorUi } from "../ui-state.ts";
import { IconButton } from "../ui/Button.tsx";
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

/**
 * A quiet line in the top bar when the pages the slides were made from have changed since: how many slides are older, a way to the review, and
 * a cross that puts it away until a page changes again. It looks once the deck is drawn, and again after a review; it changes nothing.
 */
export function PageNewsLine({ session, ui }: { session: EditorSession; ui: EditorUi }): JSX.Element | null {
  const { dialog } = useUiState(ui);
  const reviewing = dialog === "review-sources";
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
  }, [session, reviewing]);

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
            Page changed
          </span>
          <button type="button" className="ks-btn ks-page-news-review" aria-label={`${news.text}. Review`} onClick={() => ui.openDialog("review-sources")}>
            Review
          </button>
          <IconButton icon="x" label="Close until the page changes again" onClick={() => void close()} />
        </span>
      ) : null}
    </>
  );
}
