// The writing in a review: the assistant's summary once there is one, and at
// most three plain questions. What is written is held as it is typed.

import { useId } from "react";

import { IconButton } from "../../ui/Button";
import { hold, heldNow, useHeld } from "./held";

export const QUESTIONS = {
  daily: ["What went well today?", "What is first tomorrow?"],
  weekly: ["What went well?", "What is stuck?", "What matters next week?"],
  project: ["What moved it on?", "What is stuck?", "What is the next step?"],
} as const;

/** A box as high as its words. */
function Box({ id, value, onChange, rows = 2, autoFocus }: { id: string; value: string; onChange(text: string): void; rows?: number; autoFocus?: boolean }) {
  return (
    <div className="kasten-review-box" data-text={`${value}\n`}>
      <textarea id={id} rows={rows} value={value} autoFocus={autoFocus} onChange={(event) => onChange(event.target.value)} />
    </div>
  );
}

export function Questions({ held, questions }: { held: string; questions: readonly string[] }) {
  const id = useId();
  const answers = useHeld(held, (h) => h.answers);
  return (
    <section className="kasten-review-part" aria-label="Questions">
      {questions.map((question, i) => (
        <div key={question} className="kasten-review-question">
          <label htmlFor={`${id}-${i}`}>{question}</label>
          <Box id={`${id}-${i}`} value={answers[question] ?? ""} onChange={(text) => hold(held, { answers: { ...heldNow(held).answers, [question]: text } })} />
        </div>
      ))}
    </section>
  );
}

/** The summary to read and put right; it goes into the note as its first section. */
export function Summary({ held }: { held: string }) {
  const id = useId();
  const summary = useHeld(held, (h) => h.summary);
  if (summary === null) return null;
  return (
    <section className="kasten-review-part" aria-label="Summary">
      <div className="kasten-review-question">
        <div className="kasten-review-head">
          <label htmlFor={id}>Summary</label>
          <IconButton icon="close" size="sm" label="Leave the summary out" onClick={() => hold(held, { summary: null })} />
        </div>
        <Box id={id} rows={4} value={summary} onChange={(text) => hold(held, { summary: text })} />
      </div>
    </section>
  );
}
