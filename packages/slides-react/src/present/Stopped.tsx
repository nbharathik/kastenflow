// What the two windows of a talk show when there is no talk to draw: the presenter's while it waits for one, and either of them when
// its view threw. Each says what happened and has the ways on, so that a person in front of an audience is never left with a window
// that does nothing. They look as the presenter's window does.

import { type JSX, type ReactNode, useEffect, useRef } from "react";

import { type Plan, type Position, move, samePosition } from "./plan.ts";
import { moveOfKey, usePresenterKeys } from "./presenter-keys.ts";
import "./presenter.css";

interface StoppedProps {
  title: string;
  error: unknown;
  /** The ways on, as buttons. The first has the keys. */
  children: ReactNode;
}

/** A window whose view threw: what happened, and the ways on. */
export function Stopped({ title, error, children }: StoppedProps): JSX.Element {
  const ways = useRef<HTMLDivElement>(null);
  useEffect(() => ways.current?.querySelector("button")?.focus({ preventScroll: true }), []);
  return (
    <div className="ks-presenter is-waiting" role="alert">
      <p>{title}</p>
      <p className="ks-pv-none">{error instanceof Error ? error.message : String(error)}</p>
      <div ref={ways} className="ks-pv-controls">
        {children}
      </div>
    </div>
  );
}

interface ShowStoppedProps {
  error: unknown;
  /** Shows the deck again: from the slide it was on (0), or the one after it (1). */
  onAgain(by: 0 | 1): void;
  onExit(): void;
}

/** The audience's window when the show threw. Esc ends the show and the key of the next slide goes on to it, as they do in a show. */
export function ShowStopped({ error, onAgain, onExit }: ShowStoppedProps): JSX.Element {
  const ways = useRef({ onAgain, onExit });
  ways.current = { onAgain, onExit };
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "Escape") ways.current.onExit();
      // The space bar presses the button that has the focus.
      else if (event.key !== " " && moveOfKey(event) === "right") ways.current.onAgain(1);
      else return;
      event.preventDefault();
    };
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  }, []);
  return (
    <div className="ks-show" role="dialog" aria-label="Presenting">
      <Stopped title="The show ran into a problem." error={error}>
        <button type="button" className="ks-pv-button is-primary" onClick={() => onAgain(0)}>
          Show it again
        </button>
        <button type="button" className="ks-pv-button" onClick={() => onAgain(1)}>
          Next slide
        </button>
        <button type="button" className="ks-pv-button" onClick={onExit}>
          End the show
        </button>
      </Stopped>
    </div>
  );
}

interface PresenterStoppedProps {
  error: unknown;
  /** Draws the view again. */
  again(): void;
  plan: Plan;
  position: Position;
  paused: boolean;
  white: boolean;
  onGo(position: Position, paused?: boolean): void;
  onEnd(): void;
  onClose?: (() => void) | undefined;
}

const nothing = (): void => {};

/** The presenter's window when its view threw. The show goes on, so the talk is still driven from here, with the same keys. */
export function PresenterStopped({ error, again, plan, position, paused, white, onGo, onEnd, onClose }: PresenterStoppedProps): JSX.Element {
  usePresenterKeys({ plan, position, paused, white, onGo, onEnd, onResize: nothing, onToggleTimer: nothing, onResetTimer: nothing });
  const ahead = move(plan, position, "right");
  const blank = paused || white;
  return (
    <Stopped title="The presenter view ran into a problem. The show goes on." error={error}>
      <button type="button" className="ks-pv-button is-primary" onClick={() => (blank ? onGo(position, false) : onGo(ahead))} disabled={!blank && samePosition(ahead, position)}>
        Next
      </button>
      <button type="button" className="ks-pv-button" onClick={again}>
        Try again
      </button>
      <button type="button" className="ks-pv-button" onClick={onEnd}>
        End the show
      </button>
      <CloseButton onClose={onClose} />
    </Stopped>
  );
}

/** Closes the window, where the page can. */
export function CloseButton({ onClose }: { onClose?: (() => void) | undefined }): JSX.Element | null {
  if (!onClose) return null;
  return (
    <button type="button" className="ks-pv-button" onClick={onClose}>
      Close
    </button>
  );
}

/** The presenter's window with no talk: it waits for the show, or says why the show's deck will not come. */
export function Waiting({ tooLarge, onClose }: { tooLarge: boolean; onClose?: (() => void) | undefined }): JSX.Element {
  return (
    <div className="ks-presenter is-waiting" role="status">
      {tooLarge ? (
        <>
          <p>This deck is too large for the presenter view.</p>
          <p className="ks-pv-none">The show itself goes on. To see your notes here, split the deck into two smaller ones.</p>
        </>
      ) : (
        <p>Waiting for the show…</p>
      )}
      <CloseButton onClose={onClose} />
    </div>
  );
}
