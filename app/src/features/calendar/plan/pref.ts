// Whether the week shows the list of what has no day yet: a preference of
// this window, kept like the Calendar's hours.

import { useCallback, useState } from "react";

const KEY = "kasten.calendar.plan";

function load(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}

/** Whether the list is shown (it is until it is put away), and the way to switch it. */
export function usePlanPref(): [boolean, () => void] {
  const [on, setOn] = useState(load);
  const toggle = useCallback(() => {
    setOn((now) => {
      try {
        localStorage.setItem(KEY, now ? "0" : "1");
      } catch {
        // The view is a convenience; losing it is fine.
      }
      return !now;
    });
  }, []);
  return [on, toggle];
}
