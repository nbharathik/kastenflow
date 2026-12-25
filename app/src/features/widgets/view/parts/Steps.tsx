import "./inputs.css";

import { memo, useId, useRef, useState, type KeyboardEvent } from "react";

import { tickedOf } from "../../model/results";
import { all, yes } from "../../model/table";
import { useWidget, type PartProps } from "../host";

/** A list to tick off. It is one stop for Tab; the arrows go from step to step, Space ticks. */
export const StepsPart = memo(function StepsPart({ part }: PartProps) {
  const { host } = useWidget();
  const label = useId();
  const list = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);
  const steps = all(part, "step");
  const ticked = new Set(tickedOf(part));
  const at = Math.min(current, Math.max(0, steps.length - 1));

  const tick = (i: number) => {
    if (!host.editable) return;
    const next = new Set(ticked);
    if (!next.delete(i + 1)) next.add(i + 1);
    host.change(part.path, { done: next.size ? [...next].sort((a, b) => a - b).join(", ") : null });
  };
  const onKeyDown = (event: KeyboardEvent, i: number) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      tick(i);
      return;
    }
    const to = { ArrowDown: Math.min(i + 1, steps.length - 1), ArrowUp: Math.max(i - 1, 0), Home: 0, End: steps.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    list.current?.querySelectorAll<HTMLElement>('[role="checkbox"]')[to]?.focus();
  };

  return (
    <div className="kasten-w-steps">
      <div className="kasten-w-steps-head">
        <span id={label} className="kasten-w-title">
          {part.title || "Steps"}
        </span>
        {steps.length > 0 && (
          <span className="kasten-w-count">
            {ticked.size} of {steps.length}
          </span>
        )}
      </div>
      {steps.length === 0 && <p className="kasten-w-small">No steps yet</p>}
      <div ref={list} role="group" aria-labelledby={label}>
        {steps.map((step, i) => (
          <div
            key={i}
            role="checkbox"
            aria-checked={ticked.has(i + 1)}
            aria-disabled={!host.editable || undefined}
            tabIndex={i === at ? 0 : -1}
            className="kasten-w-step"
            onFocus={() => setCurrent(i)}
            onClick={() => tick(i)}
            onKeyDown={(event) => onKeyDown(event, i)}
          >
            <span className="kasten-w-tick" aria-hidden="true" />
            <span className="kasten-w-step-words">
              {yes(part, "numbered") && `${i + 1}. `}
              {step}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
});
