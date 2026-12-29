// What the reader adds to the middle of its pane's row: the page being read,
// which turns into a field to type another one into, and the zoom.

import { useState } from "react";

import { Menu } from "../../../shell/Menu";
import { zoomStep } from "./zoom";
import { LEAST_ZOOM, MOST_ZOOM, type Zoom } from "./use-pages";

interface Props {
  page: number;
  pages: number;
  scale: number;
  zoom: Zoom;
  onZoom(zoom: Zoom): void;
  onGo(page: number): void;
  /** The field for a page was left by a key: the pages take the focus. */
  onDone(): void;
}

/** "Page 3 of 12", which becomes a field to type another page into. */
function PageField({ page, pages, onGo, onDone }: Pick<Props, "page" | "pages" | "onGo" | "onDone">) {
  const [typing, setTyping] = useState<string | null>(null);
  if (typing === null) {
    return (
      <button type="button" className="kasten-reader-where" title="Go to a page" onClick={() => setTyping(String(page))}>
        Page {page} of {pages}
      </button>
    );
  }
  const go = () => {
    const n = Number.parseInt(typing, 10);
    setTyping(null);
    if (n >= 1) onGo(Math.min(n, pages));
  };
  return (
    <span className="kasten-reader-where">
      Page{" "}
      <input
        autoFocus
        inputMode="numeric"
        aria-label="Go to page"
        value={typing}
        onChange={(event) => setTyping(event.target.value.replace(/\D/g, ""))}
        onFocus={(event) => event.target.select()}
        onBlur={() => setTyping(null)}
        onKeyDown={(event) => {
          if (event.key === "Enter") go();
          else if (event.key === "Escape") setTyping(null);
          else return;
          event.preventDefault();
          onDone();
        }}
        className="kasten-reader-page-input"
      />{" "}
      of {pages}
    </span>
  );
}

export function ReaderBar({ page, pages, scale, zoom, onZoom, onGo, onDone }: Props) {
  const percent = `${Math.round(scale * 100)}%`;
  return (
    <span className="kasten-reader-bar">
      <PageField page={page} pages={pages} onGo={onGo} onDone={onDone} />
      <Menu
        label={`Zoom, ${percent}`}
        align="left"
        buttonClass="kasten-reader-where"
        items={[
          { label: "Zoom in", hint: "+", disabled: scale >= MOST_ZOOM, onSelect: () => onZoom(zoomStep(scale, 1)) },
          { label: "Zoom out", hint: "−", disabled: scale <= LEAST_ZOOM, onSelect: () => onZoom(zoomStep(scale, -1)) },
          "divider",
          { label: "Fit the width", hint: "0", checked: zoom === "width", onSelect: () => onZoom("width") },
          { label: "Fit the whole page", checked: zoom === "page", onSelect: () => onZoom("page") },
          { label: "Actual size", checked: zoom === 1, onSelect: () => onZoom(1) },
        ]}
      >
        {percent}
      </Menu>
    </span>
  );
}
