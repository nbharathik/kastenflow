// A line for a question from the audience: typed, Enter, and the talk goes on. It is kept with the slide it was asked at, for after.

import { type JSX, type KeyboardEvent, useEffect, useRef, useState } from "react";

import "./slide-picker.css";

export interface QuestionLineProps {
  onKeep(text: string): void;
  onClose(): void;
}

export function QuestionLine({ onKeep, onClose }: QuestionLineProps): JSX.Element {
  const field = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  useEffect(() => field.current?.focus({ preventScroll: true }), []);
  const keep = (): void => {
    const asked = text.trim();
    if (asked !== "") onKeep(asked);
    onClose();
  };
  const keys = (event: KeyboardEvent): void => {
    if (event.ctrlKey || event.metaKey) return;
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      onClose();
    }
  };
  return (
    <form
      className="ks-pv-dark ks-pv-question"
      aria-label="Question from the audience"
      onKeyDown={keys}
      onSubmit={(event) => {
        event.preventDefault();
        keep();
      }}
    >
      <input ref={field} type="text" className="ks-pv-find" aria-label="Question" placeholder="Question from the audience" value={text} onChange={(event) => setText(event.target.value)} />
      <button type="submit" className="ks-pv-button is-primary">
        Keep
        <kbd className="ks-pv-key">↵</kbd>
      </button>
    </form>
  );
}
