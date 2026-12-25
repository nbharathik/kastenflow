// The calm end of a talk: a dark screen with a line on it, so that a click too many shows neither the app nor the desktop. It stays until the
// person leaves, or goes back to a slide. With one screen it also says how; with a presenter's window, that window does.

import type { JSX } from "react";

export function EndScreen({ hints, onLeave, onBack }: { hints: boolean; onLeave(): void; onBack(): void }): JSX.Element {
  return (
    <div className="ks-show-end" role="status">
      <p className="ks-show-end-title">End of show</p>
      {hints ? (
        <div className="ks-show-end-ways">
          <button type="button" tabIndex={-1} onClick={onBack}>
            Last slide <kbd>←</kbd>
          </button>
          <button type="button" tabIndex={-1} onClick={onLeave}>
            Back to the deck <kbd>Esc</kbd>
          </button>
        </div>
      ) : null}
    </div>
  );
}
