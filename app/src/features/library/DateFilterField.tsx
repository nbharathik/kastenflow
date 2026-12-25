import { useState } from "react";

import { dayFrom } from "../../lib/dates";
import { Button, IconButton } from "../../ui/Button";
import { DateField } from "../../ui/DateField";
import { addMonths } from "../../ui/DayPicker";
import { DATE_PRESETS, dateFilterLabel, monthFilter, monthName, rangeEnds, rangeFilter, type DateFilter } from "./date-filter";
import { Dropdown } from "./Dropdown";

const field = "h-7 min-w-0 rounded-md border border-line bg-raised px-1.5 text-12 text-ink outline-none focus-visible:ring-2 focus-visible:ring-accent";

/** "Created" or "Updated": a preset (today, this or last week, this or last
 * month) from the list, or a chosen month or a custom range under it. */
export function DateFilterField({ label, value, onChange }: { label: "Created" | "Updated" | "Changed"; value: DateFilter; onChange(value: DateFilter): void }) {
  const custom = value.startsWith("month:") || value.startsWith("range:");
  const display = value === "any" ? `${label} any time` : custom ? `${label}: ${dateFilterLabel(value)}` : `${label} ${dateFilterLabel(value).toLowerCase()}`;
  return (
    <Dropdown
      label={label}
      value={value}
      display={display}
      active={value !== "any"}
      options={DATE_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
      onChange={(v) => onChange(v as DateFilter)}
      footer={() => <CustomDates label={label} value={value} onChange={onChange} />}
    />
  );
}

/** A month to pick, or the two days of a range: each applies as soon as it reads. */
export function CustomDates({ label, value, onChange }: { label: string; value: DateFilter; onChange(value: DateFilter): void }) {
  const [start, end] = rangeEnds(value);
  const [from, setFrom] = useState(start);
  const [to, setTo] = useState(end);
  const range = (nextFrom: string, nextTo: string) => {
    setFrom(nextFrom);
    setTo(nextTo);
    // Half typed or backwards, it waits; both ends cleared lifts the filter.
    const next = rangeFilter(nextFrom, nextTo);
    if (next !== "any" || (!nextFrom && !nextTo)) onChange(next);
  };
  return (
    <div className="space-y-2 border-t border-line p-3 text-12 text-muted">
      <MonthStep label={label} month={value.startsWith("month:") ? value.slice(6) : null} onChange={(month) => onChange(monthFilter(month))} />
      <div role="group" aria-label={`${label}: a range`} className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-1.5">
        <label htmlFor={`${label}-from`}>From</label>
        <DateField id={`${label}-from`} label={`${label} from`} value={from} onChange={(day) => range(day ?? "", to)} className={field} placeholder="Any day" past />
        <label htmlFor={`${label}-to`}>To</label>
        <DateField id={`${label}-to`} label={`${label} to`} value={to} onChange={(day) => range(from, day ?? "")} className={field} placeholder="Any day" past after={from || null} />
      </div>
      <p role="status" className="text-danger empty:hidden">
        {from && to && to < from ? "The end is before the start, so this range is not used." : ""}
      </p>
    </div>
  );
}

/** One month, stepped through: the button in the middle takes the current one. */
function MonthStep({ label, month, onChange }: { label: string; month: string | null; onChange(month: string): void }) {
  const now = dayFrom(0).slice(0, 7);
  const step = (by: number) => onChange(addMonths(`${month ?? now}-01`, by).slice(0, 7));
  return (
    <div role="group" aria-label={`${label}: a month`} className="flex items-center gap-1">
      <span className="flex-1">A month</span>
      <IconButton icon="chevron-left" label="Month before" size="sm" onClick={() => step(-1)} />
      <Button size="sm" tone="quiet" onClick={() => onChange(month ?? now)}>
        {monthName(month ?? now)}
      </Button>
      <IconButton icon="chevron" label="Month after" size="sm" onClick={() => step(1)} />
    </div>
  );
}
