// The places a project's overview can be opened in, as the setting "Show the
// project overview in" names them. Plain data, so that the preferences and
// the menus can use it without loading the overview.

export const PROJECT_PLACES = ["panel", "side", "page", "full"] as const;

export type ProjectPlace = (typeof PROJECT_PLACES)[number];

export const isProjectPlace = (value: unknown): value is ProjectPlace => typeof value === "string" && (PROJECT_PLACES as readonly string[]).includes(value);

/** What each place is called in the setting and the menus. */
export const PROJECT_PLACE_LABEL: Record<ProjectPlace, string> = {
  panel: "The page's panel",
  side: "A side peek",
  page: "The project's page",
  full: "Full size",
};
