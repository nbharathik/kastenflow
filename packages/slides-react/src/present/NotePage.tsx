// The page a note links to, over the notes in the presenter's window. The slides and the time stay in sight and the talk's keys go on;
// Esc puts the page away, before it asks to end the show.

import { type JSX, useEffect, useRef } from "react";

import type { NotePageWord } from "./note-page.ts";
import { Notes } from "./notes.tsx";
import "./note-page.css";

export function NotePage({ page, onClose }: { page: NotePageWord; onClose(): void }): JSX.Element {
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const keys = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", keys, true);
    return () => window.removeEventListener("keydown", keys, true);
  }, [onClose]);
  useEffect(() => {
    if (words.current) words.current.scrollTop = 0;
  }, [page.path, page.section]);
  return (
    <aside className="ks-pv-page ks-pv-dark" role="dialog" aria-modal="false" aria-label={page.title ?? "Page"}>
      <header className="ks-pv-page-head">
        <span className="ks-pv-page-title">{page.section ? `${page.title} › ${page.section}` : page.title}</span>
        <button type="button" className="ks-pv-button is-small" onClick={onClose}>
          Close
        </button>
      </header>
      <div ref={words} className="ks-pv-page-words" tabIndex={0}>
        {page.markdown === undefined ? null : <Notes markdown={page.markdown} />}
      </div>
    </aside>
  );
}
