// The pages a replace would change, each with a tick, its number of matches
// and the lines of the first few: the old words struck, the new ones beside
// them. The list is one stop in the Tab order: the arrow keys go from page to
// page and Space ticks. A locked page is shown, left out, with the reason.

import { memo, useId, useRef, useState, type KeyboardEvent } from "react";

import type { NoteMatches } from "../../../lib/vault/types";

interface PagesProps {
  pages: readonly NoteMatches[];
  /** The paths left out. */
  left: ReadonlySet<string>;
  replacement: string;
  busy: boolean;
  onToggle(path: string): void;
}

/** As much of the line as the core gives on each side of a match: longer lines were cut. */
const AROUND = 40;

const STEPS: Record<string, (at: number, last: number) => number> = {
  ArrowDown: (at, last) => Math.min(at + 1, last),
  ArrowUp: (at) => Math.max(at - 1, 0),
  Home: () => 0,
  End: (_, last) => last,
};

export function ReplacePages({ pages, left, replacement, busy, onToggle }: PagesProps) {
  const list = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState<string | null>(null);
  const stop = pages.some((p) => p.path === at) ? at : pages[0]?.path;
  const keys = (event: KeyboardEvent) => {
    const step = STEPS[event.key];
    if (!step || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    const boxes = [...(list.current?.querySelectorAll<HTMLInputElement>("input") ?? [])];
    boxes[step(boxes.indexOf(event.target as HTMLInputElement), boxes.length - 1)]?.focus();
  };
  return (
    <ul ref={list} className="kasten-replace-pages" aria-label="Pages to replace in" aria-busy={busy} onKeyDown={keys}>
      {pages.map((page) => (
        <Page key={page.path} page={page} replacement={replacement} ticked={!page.locked && !left.has(page.path)} stop={page.path === stop} onStand={setAt} onToggle={onToggle} />
      ))}
    </ul>
  );
}

interface PageProps {
  page: NoteMatches;
  replacement: string;
  ticked: boolean;
  /** Where Tab enters the list. */
  stop: boolean;
  onStand(path: string): void;
  onToggle(path: string): void;
}

const Page = memo(function Page({ page, replacement, ticked, stop, onStand, onToggle }: PageProps) {
  const lines = useId();
  const more = page.count - page.samples.length;
  return (
    <li className="kasten-replace-page" data-out={!ticked || undefined}>
      <label className="kasten-replace-head">
        <input
          type="checkbox"
          checked={ticked}
          // Not `disabled`: the keys and a screen reader still come by and hear why.
          aria-disabled={page.locked || undefined}
          aria-describedby={lines}
          tabIndex={stop ? 0 : -1}
          onFocus={() => onStand(page.path)}
          onChange={() => !page.locked && onToggle(page.path)}
        />
        <span className="kasten-replace-title" title={page.path}>
          {page.title || "Untitled"}
        </span>
        <span className="kasten-replace-fact">
          {page.locked ? "Locked, so left out" : `${page.count.toLocaleString()} ${page.count === 1 ? "match" : "matches"}`}
        </span>
      </label>
      <div id={lines} className="kasten-replace-lines">
        {page.samples.map((sample, i) => (
          <p key={`${sample.line}:${i}`}>
            {[...sample.before].length >= AROUND && "…"}
            {sample.before}
            <del>{sample.text}</del>
            {ticked && replacement && (
              <>
                <span className="sr-only"> becomes </span>
                <ins>{replacement}</ins>
              </>
            )}
            {sample.after}
            {[...sample.after].length >= AROUND && "…"}
          </p>
        ))}
        {more > 0 && <p className="kasten-replace-more">and {more.toLocaleString()} more</p>}
      </div>
    </li>
  );
});
