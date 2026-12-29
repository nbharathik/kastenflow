// What the hub's component tests share: a fake vault client that answers with
// a list of project summaries, and the window's stores put back to a clean start.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";

import type { ProjectStateChange, ProjectSummary } from "../../../lib/vault/project-types";
import type { NoteFile, NoteMeta, VaultClient } from "../../../lib/vault/types";
import { usePrefs } from "../../workspace/prefs";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import type { HubLayout } from "./hub-model";
import { DEFAULT_HUB, useHubPrefs } from "./hub-prefs";
import { forgetShown } from "./page/kept";
import { forgetLeft } from "./page/left";
import { ProjectsHub } from "./ProjectsHub";
import { projectNote } from "./test-support";

export const fileOf = (meta: NoteMeta): NoteFile => ({ meta, text: "" }) as NoteFile;

/** The page properties that say what a summary says. */
function propsOf(s: ProjectSummary): Record<string, unknown> {
  return {
    ...(s.status !== "Active" ? { status: s.status } : {}),
    ...(s.health ? { health: s.health } : {}),
    ...(s.archived ? { archived: true } : {}),
  };
}

export interface Fake {
  client: Record<string, ReturnType<typeof vi.fn>>;
  notes: NoteMeta[];
}

/** Puts the stores back to a clean start and gives the workspace a fake client for `list`. The gallery was chosen in an older window, unless `layout` is null (nothing saved). */
export function setup(list: ProjectSummary[], extra: Record<string, unknown> = {}, layout: HubLayout | null = "gallery"): Fake {
  localStorage.clear();
  forgetShown();
  forgetLeft();
  if (layout) localStorage.setItem("kasten.projects-hub", JSON.stringify({ "test-vault": { layout } }));
  useHubPrefs.setState({ vault: "", prefs: DEFAULT_HUB });
  usePrefs.setState({ pinnedProjects: [], projectOrder: [], tabSets: [], newTabs: false, pageLinksOpen: "here" });
  const notes = list.map((s) => projectNote(s.folder, s.title, { props: propsOf(s) }));
  const client = {
    label: "test-vault",
    kind: "vault",
    projectSummaries: vi.fn(async () => list),
    setProjectState: vi.fn(async (path: string, change: ProjectStateChange) => {
      const note = useWorkspace.getState().notes.find((n) => n.path === path)!;
      const props = { ...note.props };
      for (const [key, value] of Object.entries(change)) {
        if (value === null) delete props[key];
        else props[key] = value;
      }
      return fileOf({ ...note, props });
    }),
    updateProps: vi.fn(async (path: string, change: Record<string, unknown>) => {
      const note = useWorkspace.getState().notes.find((n) => n.path === path)!;
      const props = { ...note.props };
      for (const [key, value] of Object.entries(change)) {
        if (value === null) delete props[key];
        else props[key] = value;
      }
      return fileOf({ ...note, props });
    }),
    create: vi.fn(async (draft: { title: string; kind: string; project?: string }) => fileOf(projectNote(draft.project ?? "new", draft.title, { path: `projects/${draft.project ?? "new"}/pages/${draft.title}.md`, kind: draft.kind as NoteMeta["kind"] }))),
    tagSchemas: vi.fn(async () => []),
    tasks: vi.fn(async () => []),
    listSetups: vi.fn(async () => []),
    projectContents: vi.fn(async () => ({ pages: 0, boards: 0, decks: 0, diagrams: 0, files: 0 })),
    ...extra,
  } as unknown as Fake["client"];
  useWorkspace.setState({ client: client as unknown as VaultClient, ready: true, notes, ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  return { client, notes };
}

/** Draws the hub and waits for its first answer. */
export async function mountHub(name: "Projects as cards" | "Project list" = "Projects as cards"): Promise<void> {
  render(<ProjectsHub />);
  await screen.findByRole(name === "Project list" ? "grid" : "group", { name });
}

/** The card of a project. */
export const cardOf = (title: string): HTMLElement => screen.getByRole("button", { name: `Open ${title}` }).closest<HTMLElement>("[data-project]")!;
/** The titles of the cards shown, in order. */
export const titles = (): string[] => screen.getAllByRole("button", { name: /^Open / }).map((b) => b.getAttribute("aria-label")!.slice("Open ".length));

/** The list, its rows (not the headers of its groups) and their titles, in order. */
export const theList = (): HTMLElement => screen.getByRole("grid", { name: "Project list" });
export const rows = (): HTMLElement[] => [...theList().querySelectorAll<HTMLElement>(".ui-row")];
export const rowTitles = (): string[] => rows().map((row) => row.querySelector(".kasten-prow-title")!.textContent!);
export const rowOf = (title: string): HTMLElement => rows()[rowTitles().indexOf(title)]!;

/** Chooses from "Show": a status, what needs a look, the archive. */
export function show(name: RegExp): void {
  fireEvent.click(screen.getByRole("button", { name: /^Show:/ }));
  fireEvent.click(screen.getByRole("menuitemcheckbox", { name }));
}
/** Chooses from "Customize", which closes with it. */
export async function customize(id: string, name: RegExp | string): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "Customize" }));
  const heading = screen.getByText(id);
  const after = screen.getAllByRole("menuitemcheckbox", { name }).find((item) => heading.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING)!;
  fireEvent.click(after);
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
}
export const filterField = (): HTMLInputElement => screen.getByRole("searchbox", { name: "Find a project" });
