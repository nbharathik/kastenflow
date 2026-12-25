// A number box for Settings that keeps what you type as a draft, so typing 1
// then 5 is 15 and not two saves (the first clamped to the minimum). It saves,
// clamped to its range, when you leave the box or press Enter; an empty or
// unreadable box puts the saved number back, and one left as it was saves nothing.

import { useState } from "react";

import { FIELD } from "../../../backup/parts";

interface Props {
  value: number;
  min: number;
  max: number;
  step?: number;
  label: string;
  /** While the saved number is not known yet. */
  disabled?: boolean;
  className?: string;
  onSave(next: number): void;
}

export function NumberBox({ value, min, max, step, label, disabled = false, className = `${FIELD} w-[72px]`, onSave }: Props) {
  const [draft, setDraft] = useState(String(value));
  // A saved value that was read or changed from elsewhere shows, with no moment of the old one.
  const [seen, setSeen] = useState(value);
  if (seen !== value) {
    setSeen(value);
    setDraft(String(value));
  }

  const commit = () => {
    const typed = draft.trim() === "" ? Number.NaN : Number(draft);
    if (!Number.isFinite(typed) || typed === value) return setDraft(String(value));
    const next = Math.max(min, Math.min(max, Math.round(typed)));
    setDraft(String(next));
    if (next !== value) onSave(next);
  };

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      aria-label={label}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
      }}
      className={className}
    />
  );
}
