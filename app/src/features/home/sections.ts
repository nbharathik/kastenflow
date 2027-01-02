// Home's sections: what each one is, which column it stands in and the set
// that shows until the person changes it. The person's choice is the window
// preference `homeSections`: the shown ones in their order, and after them, as
// words an earlier version passes over, those put in the other column
// ("main:earlier").

import { chosen, type SectionDef } from "../dashboard/sections";

export type HomeSection =
  | "goon" | "needs" | "schedule" | "projects" | "pinned" | "week" | "earlier"
  | "figures" | "favourites" | "recent" | "dates" | "pages" | "todo" | "inbox" | "journal" | "boards" | "decks" | "agents";

export type Zone = "main" | "side";

/** `main` sections stand in the wide column, `side` ones in the slim column beside it. */
export const HOME_SECTIONS: readonly SectionDef<HomeSection>[] = [
  { id: "needs", label: "Needs you", icon: "circle-dot", hint: "What waits for your answer, a line and a button each", zone: "side" },
  { id: "schedule", label: "Today", icon: "calendar", hint: "Today's events and to-dos in one list, and what is left from before", zone: "main" },
  { id: "goon", label: "Go on with", icon: "history", hint: "What you worked on last, each at the place you left it", zone: "main" },
  { id: "projects", label: "Projects", icon: "project", hint: "Your projects, each with its next step", zone: "side" },
  { id: "pinned", label: "Pinned", icon: "pin", hint: "Pages, views and whiteboards you chose to show on Home", zone: "side" },
  { id: "week", label: "This week", icon: "calendar-days", hint: "Seven days, and what you worked on in each", zone: "main" },
  { id: "earlier", label: "From earlier", icon: "journal", hint: "One page or highlight a day, first those of this day in past years", zone: "side" },
  { id: "figures", label: "At a glance", icon: "gauge", hint: "One line: what is due, overdue and in the Inbox, and the next date", zone: "main" },
  { id: "favourites", label: "Favourites", icon: "star", hint: "A thin row of the notes you starred", zone: "main" },
  { id: "recent", label: "Recent", icon: "clock", hint: "What you opened and edited last, with filters", zone: "main" },
  { id: "dates", label: "Next dates", icon: "calendar-check", hint: "The next events and dated to-dos, from tomorrow on", zone: "main" },
  { id: "pages", label: "Pages", icon: "page", hint: "Every project's pages, and the rest", zone: "main" },
  { id: "todo", label: "To-dos", icon: "tasks", hint: "The first open to-dos, and a field to add one", zone: "side" },
  { id: "inbox", label: "Inbox", icon: "inbox", hint: "Quick notes waiting to be sorted", zone: "side" },
  { id: "journal", label: "Journal", icon: "journal", hint: "Today's page and the days before", zone: "side" },
  { id: "boards", label: "Whiteboards", icon: "board", hint: "Your latest whiteboards", zone: "side" },
  { id: "decks", label: "Decks", icon: "present", hint: "Your latest slide decks", zone: "side" },
  { id: "agents", label: "Agents today", icon: "agent", hint: "What agents and routines changed today, with Undo", zone: "side" },
];

/** What waits for you, the day, what you were on, the projects and a page from earlier: the order in one column. */
export const HOME_DEFAULT: readonly HomeSection[] = ["needs", "schedule", "goon", "projects", "earlier"];

/** The sections Home shows for the saved preference: a choice made in an earlier version stays as it was made. */
export const homeSections = (saved: readonly string[] | null): HomeSection[] => chosen(saved, HOME_SECTIONS, HOME_DEFAULT);

const usual = (id: HomeSection): Zone => HOME_SECTIONS.find((d) => d.id === id)?.zone ?? "main";

/** Which column each section stands in. */
export function homeZones(saved: readonly string[] | null): ReadonlyMap<HomeSection, Zone> {
  const put = new Set(saved ?? []);
  return new Map(HOME_SECTIONS.map(({ id }) => [id, put.has(`main:${id}`) ? "main" : put.has(`side:${id}`) ? "side" : usual(id)]));
}

/** What is saved for a choice of sections and columns; null for the usual one. */
export function savedHome(sections: readonly HomeSection[], zones: ReadonlyMap<HomeSection, Zone>): string[] | null {
  const moved = HOME_SECTIONS.filter(({ id }) => zones.get(id) !== usual(id)).map(({ id }) => `${zones.get(id)}:${id}`);
  const same = moved.length === 0 && sections.length === HOME_DEFAULT.length && sections.every((id, i) => id === HOME_DEFAULT[i]);
  return same ? null : [...sections, ...moved];
}

/** The shown sections of one column, in the person's order. In the usual layout what you were on leads the wide one. */
export function inZone(sections: readonly HomeSection[], zone: Zone, zones: ReadonlyMap<HomeSection, Zone>, own: boolean): HomeSection[] {
  const list = sections.filter((id) => (zones.get(id) ?? "main") === zone);
  return own || !list.includes("goon") ? list : ["goon", ...list.filter((id) => id !== "goon")];
}

/** What stands in the wide column, shared out over two of them where there is room: the first at the left, the second at the
 * right, and so on, so that what leads stays at the top and nothing changes its column as the parts fill. */
export function inColumns(list: readonly HomeSection[], two: boolean): [HomeSection[], HomeSection[]] {
  return two ? [list.filter((_, i) => i % 2 === 0), list.filter((_, i) => i % 2 === 1)] : [[...list], []];
}
