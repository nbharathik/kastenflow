// The deck's notes in the Slides editor's side panel, beside the slides: the notes page with every page tool (styles, sub-pages, links to
// pages and decks), and agents edit the same page. A sub-page opened from it opens here too, with breadcrumbs back up to the notes.

import "./deck-notes.css";

import { Suspense, useEffect, useState } from "react";

import { usePeek } from "../peek/store";
import { LazyNotePage } from "../workspace/page/LazyNotePage";
import { useWorkspace } from "../workspace/store";
import { ancestors, isWithin } from "../workspace/tree";
import { ensureDeckNotes, findDeckNotes } from "./deck-notes";

export function DeckNotesPanel({ deckPath, deckTitle }: { deckPath: string; deckTitle: string }) {
  const client = useWorkspace((s) => s.client);
  const root = useWorkspace((s) => findDeckNotes(deckPath, deckTitle, s.notes));
  const notes = useWorkspace((s) => s.notes);
  const [here, setHere] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const [attempt, setAttempt] = useState(0);

  // The notes are made the first time the panel is opened for a deck that has none. A failure (a thrown error, or no page made) is shown
  // with a way to try again, and a page that turns up later (an agent made it) clears it.
  useEffect(() => {
    if (root) {
      setProblem(null);
      return;
    }
    let live = true;
    ensureDeckNotes(deckPath, deckTitle)
      .then((made) => {
        if (live && !made) setProblem("The notes could not be made.");
      })
      .catch((err: unknown) => {
        if (live) setProblem(err instanceof Error ? err.message : String(err));
      });
    return () => {
      live = false;
    };
  }, [root === null, deckPath, attempt]);

  // A page of the notes opened from a link (which would open in the peek) is shown here instead.
  useEffect(() => {
    if (!root) return;
    return usePeek.subscribe((state) => {
      const path = state.peek?.path;
      if (path && isWithin(useWorkspace.getState().notes, path, root)) {
        setHere(path);
        usePeek.getState().close();
      }
    });
  }, [root?.path]);

  if (problem && !root) {
    return (
      <div className="flex flex-col items-start gap-2 p-4 text-13 text-muted" role="alert">
        <p>{problem}</p>
        <button
          type="button"
          className="rounded px-2 py-1 text-ink hover:bg-hover"
          onClick={() => {
            setProblem(null);
            setAttempt((n) => n + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }
  if (!root || !client) return <p className="p-4 text-13 text-muted">Opening the notes…</p>;
  const path = here && isWithin(notes, here, root) ? here : root.path;
  const page = notes.find((note) => note.path === path);
  const trail = page && path !== root.path ? [...ancestors(notes, page).filter((a) => isWithin(notes, a.path, root)), page] : [];

  return (
    <div className="kasten-deck-notes flex h-full min-h-0 flex-col">
      {trail.length > 0 ? (
        <nav aria-label="Breadcrumbs" className="flex shrink-0 flex-wrap items-center gap-1 border-b border-line px-3 py-1.5 text-12 text-muted">
          {trail.map((note, i) => (
            <span key={note.path} className="flex min-w-0 items-center gap-1">
              {i > 0 ? <span aria-hidden="true">/</span> : null}
              {i === trail.length - 1 ? (
                <span aria-current="page" className="truncate text-ink">
                  {note.title || "Untitled"}
                </span>
              ) : (
                <button type="button" className="truncate rounded px-1 hover:bg-hover hover:text-ink" onClick={() => setHere(note.path === root.path ? null : note.path)}>
                  {note.title || "Untitled"}
                </button>
              )}
            </span>
          ))}
        </nav>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <Suspense fallback={null}>
          <LazyNotePage key={path} client={client} path={path} peek linksOpen="peek-side" />
        </Suspense>
      </div>
    </div>
  );
}
