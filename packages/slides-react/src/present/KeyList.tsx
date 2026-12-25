// The list of keys in the presenter's window (?): the show's own list, with the keys that only this window has.

import { type JSX, useEffect, useRef } from "react";

import { AGAIN_KEY_PRESENTER, INK_KEYS, type KeyRow, LEAVE_KEY, SHOW_KEYS, TIMER_KEYS } from "./runtime/keys.js";
import "./slide-picker.css";

/** The size of the notes is the presenter's own. */
const NOTES_KEYS: readonly KeyRow[] = [
  ["+  −", "Larger and smaller notes"],
  ["D", "Notes scroll by themselves"],
];
/** What the show itself has to do. */
const OF_THE_SHOW = new Set(["White screen", "Full screen"]);
/** The notes are in this window already. */
const NOT_HERE = new Set(["Your notes on this screen"]);

export interface KeyListProps {
  /** The view can draw on the slide. */
  ink: boolean;
  /** The view can ask the show for its white screen and its full screen. */
  show: boolean;
  /** The deck has animations that can be played again. */
  again?: boolean;
  onClose(): void;
}

export function KeyList({ ink, show, again = false, onClose }: KeyListProps): JSX.Element {
  const close = useRef<HTMLButtonElement>(null);
  useEffect(() => close.current?.focus({ preventScroll: true }), []);
  const rows = [...SHOW_KEYS.filter(([, what]) => show || !OF_THE_SHOW.has(what)), ...(ink ? INK_KEYS.filter(([, what]) => !NOT_HERE.has(what)) : []), ...(again ? [AGAIN_KEY_PRESENTER] : []), ...TIMER_KEYS, ...NOTES_KEYS, LEAVE_KEY];
  return (
    <div className="ks-pv-dark ks-pv-over" role="dialog" aria-label="Keyboard shortcuts">
      <div className="ks-pv-over-head">
        <h2 className="ks-pv-heading">Keys</h2>
        <button ref={close} type="button" className="ks-pv-button is-small" onClick={onClose}>
          Close
        </button>
      </div>
      <dl className="ks-pv-keys">
        {rows.map(([keys, what]) => (
          <div key={what}>
            <dt>{keys}</dt>
            <dd>{what}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
