// "Aa" (Alt+C) matches case and "ab" (Alt+W) whole words, in the find bar of
// a page and in that of a PDF.

import "./option-buttons.css";

import type { KeyboardEvent as ReactKeyboardEvent } from "react";

import type { FindOptions } from "./options";

/** The options after a key pressed in the bar's field; null when the key is not one of theirs. */
export function optionsAfter(event: ReactKeyboardEvent, options: FindOptions): FindOptions | null {
  if (!event.altKey || event.ctrlKey || event.metaKey) return null;
  if (event.code === "KeyC") return { ...options, matchCase: !options.matchCase };
  if (event.code === "KeyW") return { ...options, wholeWord: !options.wholeWord };
  return null;
}

export function OptionButtons({ options, onChoose }: { options: FindOptions; onChoose(next: FindOptions): void }) {
  return (
    <>
      <button type="button" className="ui-icon-btn is-sm kasten-find-option" aria-pressed={options.matchCase} aria-label="Match case" title="Match case (Alt+C)" onClick={() => onChoose({ ...options, matchCase: !options.matchCase })}>
        <span aria-hidden="true">Aa</span>
      </button>
      <button type="button" className="ui-icon-btn is-sm kasten-find-option" aria-pressed={options.wholeWord} aria-label="Whole word" title="Whole word (Alt+W)" onClick={() => onChoose({ ...options, wholeWord: !options.wholeWord })}>
        <span aria-hidden="true" className="kasten-find-word">
          ab
        </span>
      </button>
    </>
  );
}
