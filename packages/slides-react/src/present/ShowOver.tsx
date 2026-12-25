// What the show's window draws over the slide when it is asked for: every slide to pick one from, a line for a question, and the notes of
// the slide for a person with one screen. They are fetched after the first slide is up.

import type { Deck } from "@kasten-slides/wasm";
import { type JSX, useSyncExternalStore } from "react";

import type { ImageUrl } from "../render/index.ts";
import { type Plan, type Position, type Spot } from "./plan.ts";
import { QuestionLine } from "./QuestionLine.tsx";
import type { OverStore } from "./show-over.ts";
import { Overview } from "./SlidePicker.tsx";
import { SpokenNotes } from "./SpokenNotes.tsx";
import { useNotesSize } from "./useNotesSize.ts";
import "./presenter.css";

export interface ShowOverProps {
  over: OverStore;
  deck: Deck;
  plan: Plan;
  spot: Spot | null;
  imageUrl: ImageUrl;
  onGo(position: Position): void;
  onQuestion(text: string): void;
  /** What was open is put away: the keys go back to the show. */
  onClosed(): void;
}

export function ShowOver({ over, deck, plan, spot, imageUrl, onGo, onQuestion, onClosed }: ShowOverProps): JSX.Element {
  const { open, notes } = useSyncExternalStore(over.subscribe, over.getSnapshot);
  const { size } = useNotesSize();
  const close = (): void => {
    over.close();
    onClosed();
  };
  return (
    <>
      {notes ? (
        <aside className="ks-pv-dark ks-pv-sheet" aria-label="Speaker notes">
          <SpokenNotes notes={spot?.slide.notes} slide={spot?.slide.id ?? null} step={spot?.step ?? 0} size={size} scrolling={false} />
        </aside>
      ) : null}
      {open === "slides" ? <Overview deck={deck} plan={plan} imageUrl={imageUrl} current={spot?.slide.id ?? null} onGo={onGo} onClose={close} /> : null}
      {open === "question" ? <QuestionLine onKeep={onQuestion} onClose={close} /> : null}
    </>
  );
}
