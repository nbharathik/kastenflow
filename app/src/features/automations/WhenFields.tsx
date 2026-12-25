// When an automation starts: one choice, and the fields it needs.

import { useId } from "react";

import { TagField, Problem } from "./StepFields";
import type { When } from "./types";
import { choiceOf, WEEKDAYS, WHEN_CHOICES, withChoice, type WhenChoice } from "./when";

export function WhenFields({ when, problem, onChange }: { when: When; problem?: string; onChange(when: When): void }) {
  const id = useId();
  const told = { "aria-invalid": problem !== undefined || undefined, "aria-describedby": problem ? `${id}-problem` : undefined };
  return (
    <section aria-labelledby={`${id}-title`}>
      <h3 id={`${id}-title`}>When it starts</h3>
      <div className="kasten-auto-when">
        <select className="ui-field" aria-label="Starts" value={choiceOf(when)} onChange={(event) => onChange(withChoice(when, event.target.value as WhenChoice))}>
          {WHEN_CHOICES.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.label}
            </option>
          ))}
        </select>
        {when.kind === "tag" && <TagField label="The tag that starts it" value={when.tag} invalid={problem !== undefined} describedBy={told["aria-describedby"]} onChange={(tag) => onChange({ kind: "tag", tag })} />}
        {when.kind === "time" && when.every === "month" && (
          <label className="kasten-auto-inline">
            on day
            <input
              className="ui-field"
              type="number"
              min={1}
              max={31}
              {...told}
              value={when.day === undefined || Number.isNaN(when.day) ? "" : when.day}
              onChange={(event) => onChange({ ...when, day: event.target.valueAsNumber })}
            />
          </label>
        )}
        {when.kind === "time" && (
          <label className="kasten-auto-inline">
            at
            <input className="ui-field" type="time" aria-label="Time of day" {...told} value={when.at} onChange={(event) => onChange({ ...when, at: event.target.value })} />
          </label>
        )}
      </div>
      {when.kind === "time" && when.every === "week" && (
        <div role="group" aria-label="Days of the week" className="kasten-auto-days">
          {WEEKDAYS.map((day) => {
            const picked = when.days?.includes(day.id) ?? false;
            return (
              <button
                key={day.id}
                type="button"
                className="ui-chip"
                aria-pressed={picked}
                aria-label={day.label}
                onClick={() => onChange({ ...when, days: WEEKDAYS.map((d) => d.id).filter((d) => (d === day.id ? !picked : when.days?.includes(d))) })}
              >
                {day.short}
              </button>
            );
          })}
        </div>
      )}
      <Problem id={`${id}-problem`}>{problem}</Problem>
    </section>
  );
}
