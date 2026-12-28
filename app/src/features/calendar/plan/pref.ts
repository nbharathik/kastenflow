// Whether the week shows the list of what has no day yet: a preference of
// this window, kept like the Calendar's hours.

import { useCallback, useEffect, useState, type RefObject } from "react";

import { useNarrow } from "../../../lib/use-narrow";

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

/** Under this the list and the days would each have too little (plan.css hides the list by the same width). */
const NARROW = 600;

export interface PlanShown {
  /** The list is in sight. */
  on: boolean;
  /** It is there, though a narrow calendar may hide it (plan.css): `asked` brings it back. */
  there: boolean;
  asked: boolean;
  toggle(): void;
}

/** The list beside the week as the person left it. A calendar with little room, such as one beside an open page, has only its days, until the list is asked for there. */
export function usePlan(main: RefObject<HTMLElement | null>): PlanShown {
  const [kept, keep] = usePlanPref();
  const narrow = useNarrow(main, NARROW);
  const [asked, setAsked] = useState(false);
  useEffect(() => {
    if (!narrow) setAsked(false);
  }, [narrow]);
  const ask = useCallback(() => setAsked((was) => !was), []);
  return narrow ? { on: asked, there: kept || asked, asked, toggle: ask } : { on: kept, there: kept, asked: false, toggle: keep };
}
