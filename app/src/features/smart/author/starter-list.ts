// The starters the app ships, as the "+ New" menus list them without asking
// the app (the picker asks, and adds the person's own templates). The names
// match `app/src-tauri/src/smart/starters.rs`, which has the files.

import type { HomeAction } from "../../home/actions";

export const STARTERS = [
  { id: "dashboard", name: "Dashboard", words: "counts chart table summary" },
  { id: "tracker", name: "Tracker", words: "deadlines status dates progress" },
  { id: "gallery", name: "Gallery", words: "pictures photos images grid" },
  { id: "map", name: "Map", words: "places pins world location" },
  { id: "timeline", name: "Timeline", words: "dates schedule history" },
  { id: "habits", name: "Habit tracker", words: "daily routine streak tick" },
  { id: "countdown", name: "Countdown", words: "days left until birthday holiday date" },
  { id: "reading", name: "Reading list", words: "books pages read shelf" },
  { id: "board", name: "Status board", words: "kanban cards columns drag tasks" },
  { id: "calendar", name: "Calendar", words: "month events days dates" },
  { id: "progress", name: "Goal progress", words: "goals bar target percent" },
  { id: "focus", name: "Focus timer", words: "pomodoro clock work rest minutes" },
  { id: "week", name: "This week", words: "agenda plan days to-dos events" },
] as const;

/** The ones the menus name; the rest are behind "more…". */
export const FIRST_STARTERS = STARTERS.slice(0, 5);

const flows = () => import("./flows");
const picker = () => import("./starter-picker");

/** The rows of a "New smart page" menu: the first starters, then the longer list with the rest and the person's own templates. */
export function smartChoices(): HomeAction[] {
  return [
    ...FIRST_STARTERS.map((s) => ({
      id: `smart-${s.id}`,
      label: `Smart page: ${s.name}`,
      icon: "code" as const,
      words: `smart page ${s.words}`,
      run: () => void flows().then((m) => m.newSmartPage(s.id)),
    })),
    { id: "smart-more", label: "Smart page: more…", icon: "code" as const, words: `smart page your templates own ${STARTERS.slice(5).map((s) => `${s.name} ${s.words}`).join(" ")}`, run: () => void picker().then((m) => m.chooseStarter()) },
  ];
}
