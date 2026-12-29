// The left side of the export window: the export as it will look, scaled to fit. The paper is a page of its own in a frame that runs no
// scripts; it is as tall as what it holds and the pane around it scrolls, so the keyboard stays with the dialog.

import { useLayoutEffect, useRef, useState } from "react";

import { ErrorState } from "../../../ui/States";
import { useDelayed } from "../../../ui/useDelayed";
import { fitPaper } from "../print";
import type { ExportChoices } from "../types";
import { howFar } from "./run";
import { FIRST, type Preview } from "./use-preview";

/** The width a page is drawn at, in CSS pixels: the paper's own, or a window's for a web page. */
const widthOf = ({ format, paper }: ExportChoices): number => (format === "html" ? 900 : paper === "letter" ? 816 : 794);
/** Room around the sheet. */
const EDGE = 20;

export function PreviewPane({ preview, choices, count }: { preview: Preview; choices: ExportChoices; count: number }) {
  const { drawn, waiting, progress, problem, partial, again } = preview;
  const late = useDelayed(waiting);
  return (
    <section aria-label="Preview" aria-busy={waiting} className="kasten-export-preview">
      {problem ? (
        <ErrorState title="This page could not be shown" message={problem} onRetry={again} />
      ) : (
        <div className="kasten-export-scroll" role="group" aria-label="The export as it will look" tabIndex={0}>
          {drawn?.kind === "text" && <pre className="kasten-export-text">{drawn.text}</pre>}
          {drawn?.kind === "paper" && <Paper html={drawn.html} width={widthOf(choices)} />}
        </div>
      )}
      {!problem && (late || partial) && (
        <p className="kasten-export-hint" role="status">
          {late && <span className="ui-spinner" aria-hidden="true" />}
          {late ? `${progress ? howFar(progress) : "Drawing the preview"}…` : `The first ${FIRST} of ${count} pages`}
        </p>
      )}
    </section>
  );
}

interface Sheet {
  id: number;
  html: string;
  width: number;
  /** As tall as its page; null until it has loaded. */
  height: number | null;
}

/** The latest paper. The one before stays in view until the next has loaded, so a choice never flashes. */
function Paper({ html, width }: { html: string; width: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  useLayoutEffect(() => {
    setSheets((now) => [...now.filter((s) => s.height !== null).slice(-1), { id: (now.at(-1)?.id ?? 0) + 1, html, width, height: null }]);
  }, [html, width]);
  useLayoutEffect(() => {
    const pane = box.current?.parentElement;
    if (!pane) return;
    const fit = () => setRoom(pane.clientWidth - 2 * EDGE);
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(pane);
    return () => watch.disconnect();
  }, []);

  const loaded = (id: number, frame: HTMLIFrameElement) => {
    const page = frame.contentDocument;
    // Wide tables shrink as they do in the file.
    if (page) fitPaper(page);
    const tall = page?.documentElement.scrollHeight ?? 0;
    setSheets((now) => now.filter((s) => s.id >= id).map((s) => (s.id === id ? { ...s, height: tall } : s)));
  };
  const front = sheets.find((s) => s.height !== null);
  const scale = (sheet: Sheet) => Math.min(1, Math.max(0, room) / sheet.width);

  return (
    <div ref={box} className="kasten-export-sheets" style={front && { width: front.width * scale(front), height: Math.max(front.height!, front.width * 1.3) * scale(front) }}>
      {sheets.map((sheet) => (
        <iframe
          key={sheet.id}
          title="Preview"
          aria-hidden="true"
          tabIndex={-1}
          // No scripts, forms or windows; its own origin only so that its height can be read.
          sandbox="allow-same-origin"
          srcDoc={sheet.html}
          data-ready={sheet === front || undefined}
          style={{ width: sheet.width, height: Math.max(sheet.height ?? 0, sheet.width * 1.3), transform: `scale(${scale(sheet)})` }}
          onLoad={(event) => loaded(sheet.id, event.currentTarget)}
        />
      ))}
    </div>
  );
}
