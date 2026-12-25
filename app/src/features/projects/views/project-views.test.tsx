// A project's calendar of pages, and the list of pages inside a page.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { cell, today } from "../../calendar/test-kit";
import type { TagView } from "../../../lib/vault/types";
import { useTags } from "../../tags/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { readOverview, viewNamed } from "../overview/overview";
import { ProjectView } from "./ProjectView";
import { ViewInPage } from "./ViewInPage";

const PROJECT = "projects/trip/_project.md";
const project = () => useWorkspace.getState().notes.find((n) => n.path === PROJECT)!;
const page = (title: string, props = "") => `---\ntitle: ${title}\n${props ? `props:\n  ${props}\n` : ""}---\n`;

beforeEach(async () => {
  localStorage.clear();
  const vault = new MemoryVault({
    [PROJECT]: `---\ntitle: Trip\nkind: project\n---\n`,
    "projects/trip/pages/museum.md": page("Museum", `visit: ${today}`),
    "projects/trip/pages/ferry.md": page("Ferry", `due: ${today}`),
    "projects/trip/pages/notes.md": page("Notes"),
    "library/else.md": page("Elsewhere", `due: ${today}`),
  });
  await vault.updateProps(PROJECT, { overview: ['{"properties":[{"key":"visit","type":"date"}]}'] });
  useTags.setState({ schemas: null });
  await useWorkspace.getState().connect({ client: vault });
});
afterEach(cleanup);

describe("a project's calendar of pages", () => {
  const view: TagView = { name: "Calendar", type: "calendar", scope: "project", of: "pages" };

  it("shows the project's dated pages, also by a property of its own, and makes a page that is no task", async () => {
    render(<ProjectView project={project()} view={view} onChange={() => {}} />);
    await waitFor(() => expect(within(cell(today)).getByRole("button", { name: /Museum/ })).toBeTruthy(), { timeout: 20_000 });
    expect(within(cell(today)).getByRole("button", { name: /Ferry/ })).toBeTruthy();
    expect(within(cell(today)).queryByRole("button", { name: /Elsewhere/ })).toBeNull();
    fireEvent.click(within(cell(today)).getByRole("button", { name: /^Add on/ }));
    const field = await screen.findByRole("textbox", { name: /^New page/ });
    fireEvent.change(field, { target: { value: "Castle" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(useWorkspace.getState().notes.find((n) => n.title === "Castle")).toMatchObject({ project: "trip", tags: [], props: { visit: today } }));
  });
});

describe("the list of pages inside a page", () => {
  it("keeps its sort with the project", async () => {
    render(<ViewInPage find={project} name="Pages" />);
    fireEvent.click(await screen.findByRole("button", { name: "Sort by Updated, descending" }, { timeout: 20_000 }));
    fireEvent.click(await screen.findByRole("radio", { name: "Ascending" }));
    await act(async () => {});
    await waitFor(() => expect(viewNamed(readOverview(project().props), "Pages")!.sort).toEqual([{ key: "updated", dir: "asc" }]));
  });
});
