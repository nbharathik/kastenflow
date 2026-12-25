// "Change layout": three small pictures of a project's page. Picking one puts
// its views on the page; what is written stays.

import "./layouts.css";

import { useId, useRef, useState, type KeyboardEvent } from "react";

import type { NoteMeta } from "../../../lib/vault/types";
import { Modal } from "../../../ui/Modal";
import { applyLayout } from "./apply";
import { LAYOUTS, type LayoutId } from "./layouts";

/** A page in outline: [x, y, width, height, darker]. */
type Bar = readonly [number, number, number, number, boolean?];
const lines = (x: number, y: number, widths: readonly number[]): Bar[] => widths.map((w, i) => [x, y + i * 7, w, 3]);

const PICTURES: Record<LayoutId, readonly Bar[]> = {
  "board-notes": [[8, 8, 18, 3, true], [8, 15, 18, 13], [8, 31, 18, 9], [30, 8, 18, 3, true], [30, 15, 18, 9], [52, 8, 18, 3, true], [52, 15, 18, 13], [52, 31, 18, 13], ...lines(82, 8, [30, 26, 30, 20, 28, 14])],
  "timeline-tasks": [[8, 8, 38, 5, true], [34, 16, 40, 5, true], [66, 24, 46, 5, true], ...lines(16, 39, [38, 30, 36, 24]), ...[0, 1, 2, 3].map((i): Bar => [8, 39 + i * 7, 3, 3, true]), ...lines(66, 39, [46, 38, 44, 20])],
  "sub-pages": [0, 1, 2, 3].flatMap((i): Bar[] => [[8, 10 + i * 13, 6, 7, true], [18, 12 + i * 13, 32 - (i % 2) * 8, 3], [66, 10 + i * 13, 6, 7, true], [76, 12 + i * 13, 26 + (i % 2) * 8, 3]]),
};

function Picture({ id }: { id: LayoutId }) {
  return (
    <svg viewBox="0 0 120 72" className="kasten-layout-picture" aria-hidden="true">
      {PICTURES[id].map(([x, y, width, height, dark], i) => (
        <rect key={i} x={x} y={y} width={width} height={height} rx="1.5" className={dark ? "is-dark" : undefined} />
      ))}
    </svg>
  );
}

/** The pictures in a row; the arrows go from one to the next, Enter picks. */
export function LayoutChoices({ project, onDone, small = false, focus = false }: { project: NoteMeta; onDone?: () => void; small?: boolean; focus?: boolean }) {
  const row = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowUp" ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = (at + step + LAYOUTS.length) % LAYOUTS.length;
    setAt(next);
    row.current?.querySelectorAll<HTMLElement>("button")[next]?.focus();
  };
  const pick = async (id: LayoutId) => {
    if (busy) return;
    setBusy(true);
    const done = await applyLayout(project, id);
    setBusy(false);
    if (done) onDone?.();
  };
  return (
    <div ref={row} role="group" aria-label="Layouts" className={`kasten-layouts${small ? " is-small" : ""}`} onKeyDown={onKeyDown}>
      {LAYOUTS.map((layout, i) => (
        <button key={layout.id} type="button" autoFocus={focus && i === 0} tabIndex={i === at ? 0 : -1} title={small ? layout.hint : undefined} className="kasten-layout" onFocus={() => setAt(i)} onClick={() => void pick(layout.id)}>
          <Picture id={layout.id} />
          <span className="kasten-layout-name">{layout.name}</span>
          {!small && <span className="kasten-layout-hint">{layout.hint}</span>}
        </button>
      ))}
    </div>
  );
}

export function LayoutPicker({ project, onClose }: { project: NoteMeta; onClose: () => void }) {
  const title = useId();
  return (
    <Modal labelledBy={title} onClose={onClose} className="ui-dialog kasten-layout-dialog">
      <h2 id={title} className="kasten-layout-title">
        Change layout
      </h2>
      <LayoutChoices project={project} onDone={onClose} focus />
      <p className="kasten-layout-foot">Your text stays on the page.</p>
    </Modal>
  );
}

/** The same pictures, small, for a project's page with nothing on it yet. */
export function LayoutHint({ project }: { project: NoteMeta }) {
  return (
    <section className="kasten-layout-start" aria-label="Start from a layout">
      <p>Start writing, or start from a layout</p>
      <LayoutChoices project={project} small />
    </section>
  );
}
