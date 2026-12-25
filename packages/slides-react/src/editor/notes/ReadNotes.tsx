import { type JSX, useEffect, useSyncExternalStore } from "react";

import type { AloudHost, NotesToRead } from "../host.ts";
import type { EditorSession } from "../session/session.ts";
import { IconButton } from "../ui/Button.tsx";
import { useEditorValue } from "../useEditor.ts";

const hasNotes = (notes: string | undefined): notes is string => (notes ?? "").trim() !== "";

/** The notes of slide `id`, or of the first after it that has some and is shown in the talk; null when there is none. */
export function notesFrom(slides: readonly { id: string; notes?: string; hidden?: boolean }[], id: string, after: boolean): (NotesToRead & { id: string }) | null {
  const from = slides.findIndex((slide) => slide.id === id);
  if (from < 0) return null;
  const at = slides.findIndex((slide, i) => (i > from ? !slide.hidden : i === from && !after) && hasNotes(slide.notes));
  return at < 0 ? null : { id: slides[at]!.id, label: `Slide ${at + 1}`, markdown: slides[at]!.notes ?? "" };
}

/** Reads the notes aloud and goes on with the slides, to hear how a talk goes. Only where the host has a voice. */
export function ReadNotes({ session }: { session: EditorSession }): JSX.Element | null {
  const aloud = session.host.aloud;
  return aloud ? <Button session={session} aloud={aloud} /> : null;
}

function Button({ session, aloud }: { session: EditorSession; aloud: AloudHost }): JSX.Element | null {
  const ready = useSyncExternalStore(aloud.watch, aloud.ready);
  const reading = useSyncExternalStore(aloud.watch, aloud.reading);
  const some = useEditorValue(session, (state) => notesFrom(state.deck.slides, state.slideId, false) !== null);
  // The deck closes, or its notes are put away: the reading ends with them.
  useEffect(() => () => aloud.stop(), [aloud]);
  if (!ready) return null;

  const start = () => {
    const slides = () => session.getSnapshot().deck.slides;
    let now = notesFrom(slides(), session.getSnapshot().slideId, false);
    if (!now) return;
    const show = (id: string) => {
      if (session.getSnapshot().slideId !== id) session.selectSlides([id], id);
    };
    show(now.id);
    aloud.read(now, () => {
      now = now && notesFrom(slides(), now.id, true);
      if (now) show(now.id);
      return now;
    });
  };
  return <IconButton className="ks-notes-aloud" icon={reading ? "square" : "volume-2"} label={reading ? "Stop reading" : "Read the notes aloud, slide by slide"} disabled={!some && !reading} onClick={() => (reading ? aloud.stop() : start())} />;
}
