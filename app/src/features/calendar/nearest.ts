// The day a tag database's calendar opens on: the one nearest today that has
// something on it, so nobody meets an empty month and has to look for the
// notes. Of two as near, the one to come.

import { daysBetween } from "../../lib/dates";
import type { DateItem } from "./dates";
import type { DateRange } from "./ranges";

export function nearestDay(items: readonly Pick<DateItem, "day">[], ranges: readonly Pick<DateRange, "start" | "end">[], today: string): string | null {
  let best: string | null = null;
  let far = Infinity;
  const look = (day: string) => {
    const off = daysBetween(today, day);
    // Half a day further off when it is over, which breaks a tie.
    const distance = off >= 0 ? off : -off + 0.5;
    if (distance < far) [best, far] = [day, distance];
  };
  for (const { day } of items) look(day);
  for (const { start, end } of ranges) look(start <= today && today <= end ? today : today < start ? start : end);
  return best;
}
