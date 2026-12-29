import "./live.css";

import { memo, useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";

import { Icon } from "../../../../ui/Icon";
import { useWanted } from "../../data/wanted";
import { figure } from "../../model/sums";
import { num, numberOf, one } from "../../model/table";
import { useWidget, type PartProps } from "../host";

/** How long a button is held before it repeats, and how often then. */
const HOLD_MS = 400;
const REPEAT_MS = 80;

/** Without the crumbs of adding tenths (0.1 + 0.2). */
const tidy = (n: number) => Number(n.toFixed(10));

/** A number with minus and plus. */
export const CounterPart = memo(function CounterPart({ part }: PartProps) {
  const { host } = useWidget();
  const unit = one(part, "unit");
  const step = Math.abs(num(part, "step") ?? 1) || 1;
  const min = num(part, "min") ?? -Infinity;
  const max = Math.max(min, num(part, "max") ?? Infinity);
  const goal = num(part, "goal");
  const wanted = useWanted(num(part, "value") ?? 0, (value) => host.change(part.path, { value: String(value) }, { gather: true }));
  const [typing, setTyping] = useState(false);
  const number = useRef<HTMLSpanElement>(null);
  const back = useRef(false);
  // After Enter or Escape in the field the arrows go on where they were.
  useEffect(() => {
    if (!typing && back.current) number.current?.focus();
    back.current = false;
  }, [typing]);
  const { value } = wanted;
  const name = part.title || "Counter";
  const set = (next: number) => {
    if (host.editable) wanted.set(tidy(Math.min(max, Math.max(min, next))));
  };
  const add = (steps: number) => set(wanted.now() + steps * step);
  const target = goal ?? (Number.isFinite(max) ? max : undefined);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const steps = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key];
    if (steps !== undefined) add(steps);
    else if (event.key === "Home" && Number.isFinite(min)) set(min);
    else if (event.key === "End" && Number.isFinite(max)) set(max);
    else if (event.key === "Enter" && host.editable) setTyping(true);
    else return;
    event.preventDefault();
  };

  return (
    <div className="kasten-w-counter">
      <div className="kasten-w-counter-row">
        {part.title && <span className="kasten-w-title">{part.title}</span>}
        <div className="kasten-w-counter-acts">
          <StepButton icon="minus" label={`Take ${figure(step)} off ${name}`} off={!host.editable || value <= min} onStep={() => add(-1)} />
          {typing ? (
            <Typed
              name={name}
              value={value}
              onDone={(next, byKey) => {
                back.current = byKey;
                setTyping(false);
                if (next !== null) set(next);
              }}
            />
          ) : (
            <span
              ref={number}
              role="spinbutton"
              tabIndex={0}
              className="kasten-w-counter-value"
              aria-label={name}
              aria-valuenow={value}
              aria-valuemin={Number.isFinite(min) ? min : undefined}
              aria-valuemax={Number.isFinite(max) ? max : undefined}
              aria-valuetext={figure(value, { unit })}
              aria-readonly={!host.editable || undefined}
              title={host.editable ? "Type a number" : undefined}
              onClick={() => host.editable && setTyping(true)}
              onKeyDown={onKeyDown}
            >
              {figure(value, { unit })}
            </span>
          )}
          <StepButton icon="plus" label={`Add ${figure(step)} to ${name}`} off={!host.editable || value >= max} onStep={() => add(1)} />
        </div>
      </div>
      {target !== undefined && target > 0 && (
        <div className="kasten-w-counter-goal">
          <div className="kasten-w-bar" aria-hidden="true">
            <span style={{ transform: `scaleX(${Math.min(1, Math.max(0, value / target))})` }} />
          </div>
          <span className="kasten-w-fact">
            {figure(value)} of {figure(target)}
          </span>
        </div>
      )}
    </div>
  );
});

/** Counts as it is pressed and goes on while it is held. A finger may be about to scroll, so there the tap counts. */
function StepButton({ icon, label, off, onStep }: { icon: "minus" | "plus"; label: string; off: boolean; onStep(): void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pressed = useRef(false);
  const latest = useRef({ off, onStep });
  latest.current = { off, onStep };
  const stop = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  // Let go outside the window, or taken away while it is held.
  useEffect(() => {
    return () => stop();
  }, []);
  const go = () => {
    if (latest.current.off) return stop();
    latest.current.onStep();
    timer.current = setTimeout(go, REPEAT_MS);
  };
  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || event.pointerType === "touch") return;
    pressed.current = true;
    stop();
    if (off) return;
    onStep();
    timer.current = setTimeout(go, HOLD_MS);
  };
  const onClick = (event: MouseEvent) => {
    const counted = pressed.current && event.detail > 0;
    pressed.current = false;
    if (!counted && !off) onStep();
  };
  return (
    <button
      type="button"
      className="kasten-w-counter-step"
      aria-label={label}
      aria-disabled={off || undefined}
      onPointerDown={onPointerDown}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onBlur={stop}
      onClick={onClick}
    >
      <Icon name={icon} className="size-4" />
    </button>
  );
}

/** The field over the number. Enter or leaving it keeps what was typed, Escape does not. */
function Typed({ name, value, onDone }: { name: string; value: number; onDone(next: number | null, byKey: boolean): void }) {
  const [text, setText] = useState(String(value));
  const settled = useRef(false);
  const field = useRef<HTMLInputElement>(null);
  const settle = (keep: boolean, byKey = false) => {
    if (settled.current) return;
    settled.current = true;
    onDone(keep ? (numberOf(text) ?? null) : null, byKey);
  };
  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);
  return (
    <input
      ref={field}
      className="kasten-w-counter-value is-typed"
      inputMode="decimal"
      aria-label={name}
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => settle(true)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || (event.key !== "Enter" && event.key !== "Escape")) return;
        event.preventDefault();
        event.stopPropagation();
        settle(event.key === "Enter", true);
      }}
    />
  );
}
