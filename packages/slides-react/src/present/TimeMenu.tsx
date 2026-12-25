// What a press on the talk's time opens: stop it for a break, start it again from nothing, and how long the talk is meant to take.

import { type JSX, type ReactNode, useState } from "react";

import { PvItem, PvPopup } from "./PvPopup.tsx";
import { LENGTHS, LONGEST } from "./talk-length.ts";

export interface TimeMenuProps {
  /** What is on the button: the time itself. */
  button: ReactNode;
  paused: boolean;
  minutes: number | null;
  onToggle(): void;
  onReset(): void;
  onMinutes(minutes: number | null): void;
}

export function TimeMenu({ button, paused, minutes, onToggle, onReset, onMinutes }: TimeMenuProps): JSX.Element {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const own = minutes !== null && !LENGTHS.some((one) => one === minutes);
  const show = (on: boolean): void => {
    setTyped(own ? String(minutes) : "");
    setOpen(on);
  };
  const pick = (run: () => void) => () => {
    setOpen(false);
    run();
  };
  const set = (value: number | null): void => pick(() => onMinutes(value))();
  const enter = (): void => {
    const value = Number(typed);
    if (Number.isInteger(value) && value >= 1 && value <= LONGEST) set(value);
  };
  return (
    <PvPopup label="Time of the talk" open={open} setOpen={show} button={button} className="ks-pv-time-button" title="Pause the time, or set how long the talk is to take" place="down-left" form>
      <PvItem label={paused ? "Go on" : "Pause"} hint="T" onPick={pick(onToggle)} />
      <PvItem label="Start the time again" hint="R" onPick={pick(onReset)} />
      <hr className="ks-pv-menu-rule" />
      <p className="ks-pv-menu-heading" id="ks-pv-length">
        Length of the talk
      </p>
      <div className="ks-pv-lengths" role="group" aria-labelledby="ks-pv-length">
        {LENGTHS.map((one) => (
          <button key={one} type="button" className="ks-pv-chip" aria-pressed={minutes === one} aria-label={`${one} minutes`} onClick={() => set(one)}>
            {one}
          </button>
        ))}
        <input
          type="text"
          inputMode="numeric"
          className="ks-pv-field"
          aria-label="Another length, in minutes"
          placeholder="min"
          value={typed}
          onChange={(event) => setTyped(event.target.value.replace(/\D/g, "").slice(0, 3))}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            enter();
          }}
        />
      </div>
      {minutes !== null ? <PvItem label="No length" onPick={() => set(null)} /> : null}
    </PvPopup>
  );
}
