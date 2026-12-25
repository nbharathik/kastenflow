// What Home adds to its pane's row: the greeting and the date as one quiet
// line, "+ New" and Customize.

import { useNow, useToday } from "../../lib/use-today";
import { Customize } from "../dashboard/Customize";
import { sameList } from "../dashboard/sections";
import { usePrefs } from "../workspace/prefs";
import { NewMenu } from "./NewMenu";
import { HOME_DEFAULT, HOME_SECTIONS, homeSections } from "./sections";

export function greeting(hour = new Date().getHours()): string {
  if (hour < 5) return "Good evening";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const dateLine = (now: Date) => now.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });

export function HomeAside() {
  const sections = homeSections(usePrefs((s) => s.homeSections));
  // The clock moves the greeting on (morning to afternoon) and the day rolls at midnight.
  useNow(60_000);
  useToday();
  const now = new Date();
  return (
    <>
      <p className="kasten-home-hello">
        {greeting(now.getHours())} · {dateLine(now)}
      </p>
      <Customize
        label="Home"
        defs={HOME_SECTIONS}
        sections={sections}
        defaults={HOME_DEFAULT}
        resetLabel="Reset to the simple layout"
        onChange={(next) => usePrefs.getState().set({ homeSections: sameList(next, HOME_DEFAULT) ? null : next })}
      />
      <NewMenu />
    </>
  );
}
