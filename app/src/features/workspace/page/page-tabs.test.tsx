// Which pages have a project's row of tabs over them: a project, and a page
// that holds pages from before the two were one.

import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../preview/memory-vault";
import { useWorkspace } from "../store";
import { NotePage } from "./NotePage";

const page = (id: string, head = "") => `---\nid: ${id}\ntitle: ${id}\n${head}---\nWords of ${id}.\n`;
const SEED = {
  "projects/garden/_project.md": "---\nid: Garden\ntitle: Garden\ntype: project\n---\n",
  "projects/garden/pages/beds.md": page("Beds"),
  "projects/garden/pages/tulips.md": page("Tulips", "parent: Beds\n"),
  "library/trip.md": page("Trip"),
  "library/packing.md": page("Packing", "parent: Trip\n"),
  "library/talk.md": page("Talk", "layout: talk\n"),
  "library/talk-notes.md": page("Talk notes", "parent: Talk\n"),
  "library/start.md": page("Start", "props:\n  home: true\n"),
  "library/start-notes.md": page("Start notes", "parent: Start\n"),
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it.each([
  ["a page with pages in it", "library/trip.md", "Trip", true],
  ["a project without any", "projects/garden/_project.md", "Garden", true],
  ["a page with nothing in it", "library/packing.md", "Packing", false],
  ["a page inside a project, which has the project's tabs over the project", "projects/garden/pages/beds.md", "Beds", false],
  ["a talk", "library/talk.md", "Talk", false],
  ["the page that is Home", "library/start.md", "Start", false],
])("%s", async (_, path, title, has) => {
  const vault = new MemoryVault(SEED);
  await useWorkspace.getState().connect({ client: vault });
  useWorkspace.getState().openPath(path);
  render(<NotePage client={vault} path={path} />);
  await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 });
  await act(async () => {});
  // The row, or its place while its file loads.
  expect((screen.queryByRole("tablist", { name: `Views of ${title}` }) ?? document.querySelector(".kasten-project-tabs-wait")) !== null).toBe(has);
});
