// The top of the presenter's view: the time and the pace at the left, what needs saying in the middle, and at the right the time of day,
// the screens and the end of the show. Everything else the window can do is in the list at the foot.

import type { JSX, ReactNode } from "react";

import { PvIcon } from "./PvIcon.tsx";

/** A line the presenter should see. Only one kind has something to press. */
export function HeadNote({ fact, children }: { fact?: string; children: ReactNode }): JSX.Element {
  return (
    <span className="ks-pv-fact ks-pv-jump" data-fact={fact} role="status">
      {children}
    </span>
  );
}

export interface PresenterHeadProps {
  title: string;
  /** The time and the pace. */
  time: ReactNode;
  clock: ReactNode;
  /** What needs saying now. */
  notes: ReactNode;
  /** The run-through's own buttons, while one is timed. */
  rehearsal: ReactNode;
  onSwapScreens?: (() => void) | undefined;
  onEnd?: (() => void) | undefined;
  /** Closes this window, for a view that cannot end the show. */
  onClose?: (() => void) | undefined;
}

export function PresenterHead({ title, time, clock, notes, rehearsal, onSwapScreens, onEnd, onClose }: PresenterHeadProps): JSX.Element {
  return (
    <header className="ks-pv-head">
      <h1 className="ks-pv-title">{title}</h1>
      {time}
      <div className="ks-pv-says">
        {notes}
        {rehearsal}
      </div>
      {clock}
      {onSwapScreens ? (
        <button type="button" className="ks-pv-tool" onClick={onSwapScreens} title="Put the show on the other screen, and this window here">
          <PvIcon name="monitor-play" />
          <span className="ks-pv-tool-label">Swap screens</span>
        </button>
      ) : null}
      {onEnd ? (
        <button type="button" className="ks-pv-button ks-pv-end" onClick={onEnd} title="End the show (Esc twice)">
          End
          <kbd className="ks-pv-key">Esc</kbd>
        </button>
      ) : onClose ? (
        <button type="button" className="ks-pv-button ks-pv-end" onClick={onClose}>
          Close
        </button>
      ) : null}
    </header>
  );
}
