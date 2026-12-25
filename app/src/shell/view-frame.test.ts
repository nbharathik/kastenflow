// Every view stands in the one frame (ui/ViewFrame.tsx): its name and actions
// in the pane's row, one left edge, two widths. The views below still draw a
// title or a frame of their own. The list only gets shorter: a view that has
// moved to ViewFrame is taken off it, and no view is added.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), process.cwd().endsWith("app") ? "" : "app", "src");

/** The file that draws each view. */
const VIEWS: Record<string, string> = {
  boards: "features/boards/BoardsHome.tsx",
  calendar: "features/calendar/CalendarView.tsx",
  collections: "features/collections/CollectionsView.tsx",
  diagrams: "features/diagrams/DiagramsHome.tsx",
  graph: "features/graph/GraphView.tsx",
  highlights: "features/sources/HighlightsHome.tsx",
  history: "features/review/History.tsx",
  home: "features/home/Home.tsx",
  import: "features/import/ImportView.tsx",
  inbox: "features/inbox/Inbox.tsx",
  library: "features/library/LibraryView.tsx",
  overview: "features/projects/overview/ProjectOverview.tsx",
  projects: "features/projects/hub/ProjectsHub.tsx",
  references: "features/references/ReferencesView.tsx",
  review: "features/review/Review.tsx",
  reviews: "features/review-screens/ReviewScreens.tsx",
  settings: "features/workspace/views/settings/SettingsPage.tsx",
  slides: "features/slides/SlidesHome.tsx",
  tags: "features/tags/TagsHome.tsx",
  tagDatabase: "features/tags/TagDatabase.tsx",
  tasks: "features/tasks/TasksView.tsx",
  trash: "features/workspace/views/Trash.tsx",
};

/** Still with a frame or a title of their own. */
const OWN_FRAME = ["calendar", "home", "inbox", "settings", "slides", "tagDatabase", "tags", "tasks"];

/** Its name goes to the row: a frame given a title, and no heading drawn beside it. */
const framed = (source: string) => /<ViewFrame\s[^>]*?title=/s.test(source) && !/<h1[\s>]/.test(source);

describe("the views and their frame", () => {
  it("stand in the shared frame, but for the ones still listed", () => {
    const own = Object.entries(VIEWS)
      .filter(([, file]) => !framed(readFileSync(join(SRC, file), "utf8")))
      .map(([view]) => view);
    // More than the list: a view left the frame. Fewer: take it off the list.
    expect(own.sort()).toEqual(OWN_FRAME);
  });
});
