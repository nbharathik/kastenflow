// Finds words in what a terminal printed, with the look of the page's own
// find bar. The match shown is picked in the terminal, so it can be copied.

import "../pages/editor/find/find.css";

import { useEffect, useRef, useState } from "react";

import { IconButton } from "../../ui/Button";
import { findAll, MOST, nearest, type Match } from "./find";
import { termOf } from "./registry";

function show(id: string, match: Match | undefined): void {
  const term = termOf(id);
  if (!term) return;
  if (!match) return term.clearSelection();
  term.select(match.col, match.row, match.cells);
  const top = term.buffer.active.viewportY;
  // In the middle, unless it is in sight already.
  if (match.row < top || match.row >= top + term.rows) term.scrollToLine(Math.max(0, match.row - Math.floor(term.rows / 2)));
}

function look(id: string, query: string): Match[] {
  const term = termOf(id);
  return term ? findAll(term.buffer.active, query, term.cols) : [];
}

export function FindBar({ id, asked, onClose }: { id: string; asked: number; onClose(): void }) {
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ matches: Match[]; at: number }>({ matches: [], at: 0 });
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [asked]);

  const search = (text: string) => {
    setQuery(text);
    const matches = look(id, text);
    const term = termOf(id);
    const at = nearest(matches, term ? term.buffer.active.viewportY + term.rows - 1 : 0);
    setFound({ matches, at });
    show(id, matches[at]);
  };
  // What was printed meanwhile counts too: it is looked through again, from the match shown.
  const step = (by: 1 | -1) => {
    const matches = look(id, query);
    if (matches.length === 0) return setFound({ matches, at: 0 });
    const now = found.matches[found.at];
    const was = now ? matches.findIndex((m) => m.row === now.row && m.col === now.col) : -1;
    const at = ((was < 0 ? Math.min(found.at, matches.length - 1) : was) + by + matches.length) % matches.length;
    setFound({ matches, at });
    show(id, matches[at]);
  };

  const { matches, at } = found;
  const count = !query ? "" : matches.length === 0 ? "No results" : `${at + 1} of ${matches.length}${matches.length >= MOST ? "+" : ""}`;
  return (
    <div className="kasten-find-bar kasten-term-find" role="search" aria-label="Find in the terminal">
      <div className="kasten-find-row">
        <input
          ref={input}
          className="kasten-find-input"
          aria-label="Find in the terminal"
          placeholder="Find in the terminal"
          value={query}
          onChange={(event) => search(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Escape") onClose();
            // The newest lines are at the end, so Enter goes up from there, as terminals do.
            else if (event.key === "Enter") step(event.shiftKey ? 1 : -1);
            else return;
            event.preventDefault();
          }}
        />
        <span className="kasten-find-count" aria-live="polite">
          {count}
        </span>
        <IconButton icon="chevron-up" size="sm" label="Previous match" title="Previous match (Enter)" disabled={matches.length === 0} onClick={() => step(-1)} />
        <IconButton icon="chevron-down" size="sm" label="Next match" title="Next match (Shift+Enter)" disabled={matches.length === 0} onClick={() => step(1)} />
        <IconButton icon="close" size="sm" label="Close find" onClick={onClose} />
      </div>
    </div>
  );
}
