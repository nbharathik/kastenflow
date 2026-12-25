import "./inputs.css";

import { memo, useEffect, useId, useRef, useState, type CSSProperties } from "react";

import { figure } from "../../model/sums";
import { num, one } from "../../model/table";
import { useWidget, type PartProps } from "../host";
import { numberIn } from "./typed";

/** A number to drag, or to type once it is clicked. */
export const SliderPart = memo(function SliderPart({ part }: PartProps) {
  const { host } = useWidget();
  const id = useId();
  const [typing, setTyping] = useState(false);
  const min = num(part, "min") ?? 0;
  const max = Math.max(min, num(part, "max") ?? 100);
  const step = num(part, "step") ?? 1;
  const value = Math.min(max, Math.max(min, num(part, "value") ?? min));
  const shown = figure(value, { unit: one(part, "unit") });
  const name = part.title || "Slider";
  const set = (next: string) => host.change(part.path, { value: next }, { gather: true });

  return (
    <div className="kasten-w-slider">
      <div className="kasten-w-row">
        <label htmlFor={id} className="kasten-w-label">
          {name}
        </label>
        {typing ? (
          <Exact
            name={name}
            value={value}
            onDone={(next) => {
              setTyping(false);
              if (next !== null) set(String(Math.min(max, Math.max(min, next))));
            }}
          />
        ) : (
          <button type="button" className="kasten-w-slider-value" disabled={!host.editable} aria-label={`${name}: ${shown}. Type a number`} title="Type a number" onClick={() => setTyping(true)}>
            {shown}
          </button>
        )}
      </div>
      <input
        id={id}
        type="range"
        className="kasten-w-range"
        min={min}
        max={max}
        step={step > 0 ? step : "any"}
        value={value}
        disabled={!host.editable}
        aria-valuetext={shown}
        style={{ "--at": max > min ? (value - min) / (max - min) : 0 } as CSSProperties}
        onChange={(event) => set(event.target.value)}
      />
    </div>
  );
});

/** The small field over the slider's number. Enter or leaving it keeps the number, Escape does not. */
function Exact({ name, value, onDone }: { name: string; value: number; onDone(next: number | null): void }) {
  const [text, setText] = useState(String(value));
  const input = useRef<HTMLInputElement>(null);
  const settled = useRef(false);
  const settle = (keep: boolean) => {
    if (settled.current) return;
    settled.current = true;
    const next = numberIn(text);
    onDone(keep && next !== null && next !== value ? next : null);
  };
  const latest = useRef(settle);
  useEffect(() => {
    latest.current = settle;
  });
  useEffect(() => {
    settled.current = false;
    input.current?.focus();
    input.current?.select();
    // Taken away while it is typed in, as with a hidden tab: the number is kept.
    return () => latest.current(true);
  }, []);
  return (
    <input
      ref={input}
      className="kasten-w-exact"
      inputMode="decimal"
      aria-label={name}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => settle(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        event.stopPropagation();
        settle(event.key === "Enter");
      }}
    />
  );
}
