// A project's home draws a card for each section. A card that does not read
// the project's pages (the quick note, the to-dos) must not draw again each
// time a note anywhere in the vault changes.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { NoteMeta } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { ProjectSection } from "./ProjectSections";

const drawn = vi.hoisted(() => ({ todo: 0, capture: 0 }));

vi.mock("../dashboard/TodoList", () => ({
  TodoList: () => {
    drawn.todo++;
    return <div>to-dos</div>;
  },
}));
vi.mock("../workspace/views/Capture", () => ({
  Capture: () => {
    drawn.capture++;
    return <div>capture</div>;
  },
}));

const project = { path: "projects/p/_project.md", title: "P", kind: "project", project: "p", modified: 1, props: {}, tags: [] } as unknown as NoteMeta;
const other = { path: "projects/p/pages/a.md", title: "A", kind: "page", project: "p", modified: 2, props: {}, tags: [] } as unknown as NoteMeta;

beforeEach(() => {
  drawn.todo = 0;
  drawn.capture = 0;
  useWorkspace.setState({ notes: [project] });
});
afterEach(cleanup);

describe("the sections of a project's home", () => {
  it("leave the quick note and the to-dos alone when the notes change", () => {
    render(
      <>
        <ProjectSection id="capture" project={project} folder="p" />
        <ProjectSection id="todo" project={project} folder="p" />
      </>,
    );
    const first = { ...drawn };
    act(() => useWorkspace.setState({ notes: [project, other] }));
    act(() => useWorkspace.setState({ notes: [project, other, { ...other, path: "projects/p/pages/b.md" }] }));
    expect(drawn).toEqual(first);
  });

  it("follow the notes in the sections that list them", () => {
    const view = render(<ProjectSection id="pages" project={project} folder="p" />);
    expect(view.queryByText("A")).toBeNull();
    act(() => useWorkspace.setState({ notes: [project, other] }));
    expect(view.getByText("A")).toBeTruthy();
  });
});
