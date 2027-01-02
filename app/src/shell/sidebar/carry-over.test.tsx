// What 1.2.5 saved, word for word as its own code wrote it after a project
// was pinned and one moved, a page pinned, a project starred, Slides pinned
// and Journal unpinned, Pages folded, a project opened and the edge dragged:
// this version shows the same, with the pages under the projects in one section.

import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

const SAVED = {
  "kasten.prefs":
    '{"font":"default","textSize":"normal","pageWidth":"normal","spellcheck":true,"accent":"blue","favourites":["projects/p2/_project.md"],"projectOrder":["p3","p0","p2","p1","p4"],"pinnedProjects":["p3"],"journalDays":true,"peekMode":"center","newTabs":false,"homeSections":null,"homeFilter":"all","homeProject":null,"homeLayout":"list","tabSets":[],"calendarShow":{"journal":true,"dated":true,"tasks":true,"mentions":true,"made":false},"weekStart":1,"sidebarWidth":304,"motion":"system","foldedSections":["Pages"],"pageLinksOpen":"here","rightReplaces":true,"plusOpensRight":false,"sidebarShowCards":false,"pinnedPages":["projects/p3/pages/n263.md"],"navPinned":["inbox","tasks","calendar","slides"],"moreViews":false,"propsFold":"auto","propsFolded":{},"keepTabs":4,"subItemsOpen":{},"agentTint":false}',
  "kasten.expanded": '["projects/p3/_project.md"]',
};

const project = (n: number) => [`projects/p${n}/_project.md`, `---\ntitle: Project ${n}\ntype: project\n---\n`];
const page = (path: string, title: string) => [path, `---\ntitle: ${title}\n---\n`];
const VAULT = Object.fromEntries([
  ...[0, 1, 2, 3, 4].map(project),
  page("projects/p3/pages/n23.md", "accuracy cache"),
  page("projects/p3/pages/n263.md", "album paper"),
  page("library/loose.md", "Loose"),
]) as Record<string, string>;

afterEach(cleanup);

it("shows a sidebar arranged in 1.2.5 as it was", async () => {
  localStorage.clear();
  for (const [key, value] of Object.entries(SAVED)) localStorage.setItem(key, value);
  // Read as at a start: what is saved is loaded with the modules.
  const { useWorkspace } = await import("../../features/workspace/store");
  const { MemoryVault } = await import("../../features/workspace/preview/memory-vault");
  const { SidebarDock } = await import("./SidebarDock");
  const { section, titles } = await import("./test-tree");
  await useWorkspace.getState().connect({ client: new MemoryVault(VAULT) });
  render(<SidebarDock open edge />);
  expect([...document.querySelectorAll(".side-view-name")].map((el) => el.textContent)).toEqual(["Home", "Inbox", "Tasks", "Calendar", "Slides"]);
  expect(screen.getAllByRole("group").flatMap((el) => el.dataset.section ?? [])).toEqual(["Favourites", "Pages"]);
  expect(titles("Favourites")).toEqual(["Project 2"]);
  // The pinned one first and open, with its pinned page on top.
  expect(titles("Pages")).toEqual(["Project 3", "album paper", "accuracy cache", "Project 0", "Project 2", "Project 1", "Project 4", "Loose"]);
  expect(section("Pages").querySelectorAll('[aria-label="Pinned"]')).toHaveLength(2);
  expect(document.querySelector<HTMLElement>(".side-dock")!.style.getPropertyValue("--side-w")).toBe("304px");
});
