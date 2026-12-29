// The weekly reminder's switch, at the foot of the weekly review: a banner on
// Home, off until switched on here or in Settings.

import { useId } from "react";

import { useVaultReview } from "./review-prefs";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function WeeklyReminder() {
  const [prefs, change] = useVaultReview();
  const id = useId();
  return (
    <div className="kasten-review-remind" role="group" aria-label="Weekly reminder">
      <label className="kasten-review-check">
        <input type="checkbox" checked={prefs.remind} onChange={(event) => change({ remind: event.target.checked, snoozed: null })} />
        Remind me to do the weekly review
      </label>
      <label htmlFor={`${id}-day`} className="text-13 text-muted">
        on
      </label>
      <select id={`${id}-day`} aria-label="Reminder day" disabled={!prefs.remind} value={prefs.weekday} onChange={(event) => change({ weekday: Number(event.target.value) })} className="h-7 rounded-[4px] bg-well px-1.5 text-13">
        {WEEKDAYS.map((name, day) => (
          <option key={name} value={day}>
            {name}
          </option>
        ))}
      </select>
      <span className="text-12 text-muted">A banner on Home, nothing more.</span>
    </div>
  );
}
