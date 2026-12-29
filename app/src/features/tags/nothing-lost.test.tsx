// What a slip in a database costs: nothing. A view, a cell, a property, an
// option and a tag can all be changed and taken back, and a page made in a
// view does not vanish from it.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { forgetSteps, undoLast } from "../workspace/undo";
import { setValue } from "./actions";
import { applyChange, changeOf } from "./property-changes";
import RenameTag from "./rename/RenameTag";
import { askToRename, useRenameRequest } from "./rename/request";
import { saveValue } from "./save-value";
import { useTags } from "./store";
import { TagDatabase } from "./TagDatabase";
import { openTable } from "./views/table/testing";

const TASK =
  "name: task\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\n  - {key: due, type: date}\nviews:\n  - {name: All, type: table}\n  - {name: Open, type: gallery, filter: [{key: status, op: is_not, value: Done}, {key: due, op: not_empty}]}\n  - {name: Doing, type: list, filter: [{key: status, op: is, value: Doing}], sort: [{key: status, dir: asc}]}\n";
const SEED = {
  "tags/task.yaml": TASK,
  "tags/film.yaml": "name: film\nproperties:\n  - {key: status, type: text}\n  - {key: year, type: number}\nviews:\n  - {name: All, type: list}\n",
  "library/a.md": "---\ntitle: Write intro\ntags: [task]\nprops:\n  status: Doing\n  due: 2026-10-02\n---\nA\n",
  "library/b.md": "---\ntitle: Book flights\ntags: [task, travel]\nprops:\n  status: Todo\n---\nB\n",
  "library/c.md": "---\ntitle: Heat\ntags: [film]\nprops:\n  year: 1995\n---\nC\n",
};

let vault: MemoryVault;
const schema = async (tag: string) => (await vault.tagSchemas()).find((s) => s.name === tag)!;
const props = async (path: string) => (await vault.read(path)).meta.props;
const notice = () => useWorkspace.getState().toasts.at(-1);

beforeEach(async () => {
  localStorage.clear();
  forgetSteps();
  useTags.setState({ schemas: null });
  useRenameRequest.getState().close();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ place: { view: "tags" }, toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useTags.getState().load();
});
afterEach(cleanup);

describe("a slip in a database", () => {
  it("brings a deleted view back, as it was and in front", async () => {
    const before = (await schema("task")).views;
    render(<TagDatabase tag="task" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Doing" }));
    fireEvent.click(screen.getByRole("button", { name: "Options for the view Doing" }));
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Delete view" })));
    await expect.poll(async () => (await schema("task")).views.map((v) => v.name)).toEqual(["All", "Open"]);
    expect(notice()?.text).toBe("Deleted the view “Doing”");
    expect(notice()?.action?.label).toBe("Undo");
    await act(async () => undoLast());
    expect((await schema("task")).views).toEqual(before);
    expect(screen.getByRole("tab", { name: "Doing" }).getAttribute("aria-selected")).toBe("true");
  });

  it("keeps the views and settings of a newer version whatever is saved, and can still be undone", async () => {
    const newer = "name: shelf\nviews:\n  - {name: All, type: table, density: cosy, filter: [{key: title, op: near, value: x}, {key: title, op: contains, value: Heat}]}\n  - {name: Roadmap, type: roadmap, lanes: [a, b]}\n  - {name: Cards, type: gallery}\n";
    vault = new MemoryVault({ ...SEED, "tags/shelf.yaml": newer });
    await useWorkspace.getState().connect({ client: vault });
    await useTags.getState().load();
    const views = async () => (await schema("shelf")).views;
    const before = await views();
    render(<TagDatabase tag="shelf" />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["All", "Cards"]);
    fireEvent.click(screen.getByRole("button", { name: /^Remove the filter/ }));
    await expect.poll(views).toEqual([{ ...before[0], filter: [{ key: "title", op: "near", value: "x" }] }, before[1], before[2]]);
    await act(async () => undoLast());
    expect(await views()).toEqual(before);
  });

  it("puts back a cell that was cleared, and leaves it when it changed since", async () => {
    const { vault: opened, grid } = await openTable(SEED);
    vault = opened;
    const press = (key: string) => act(async () => void fireEvent.keyDown(grid, { key }));
    const at = () => grid.querySelector('[aria-selected="true"]')?.closest('[role="row"]')?.querySelector(".kasten-table-title")?.textContent;
    grid.focus();
    for (let i = 0; i < 3 && at() !== "Write intro"; i++) await press("ArrowDown");
    await press("ArrowRight");
    await press("Delete");
    await expect.poll(async () => (await props("library/a.md")).status).toBeUndefined();
    expect(notice()?.text).toBe("Cleared status of “Write intro”");
    await act(async () => undoLast());
    expect((await props("library/a.md")).status).toBe("Doing");

    // Set by somebody else after it was cleared: what they wrote stays.
    await press("Delete");
    await expect.poll(async () => (await props("library/a.md")).status).toBeUndefined();
    await act(async () => void (await setValue("library/a.md", "status", "Done")));
    await act(async () => undoLast());
    expect((await props("library/a.md")).status).toBe("Done");
  });

  it("changes a value that could not be typed again in one commit, and names it where there is no history", async () => {
    const stray = { "library/a.md": SEED["library/a.md"].replace("Doing", "Exploring") };
    const { vault: opened } = await openTable({ ...SEED, ...stray });
    vault = opened;
    const note = () => useWorkspace.getState().notes.find((n) => n.path === "library/a.md")!;
    await act(async () => void (await saveValue(note(), "status", null)));
    expect(notice()?.text).toBe("Cleared status of “Write intro”. It was “Exploring”");
    expect(notice()?.action).toBeUndefined();
    cleanup();

    const { vault: second } = await openTable({ ...SEED, ...stray });
    vault = second;
    const ran: unknown[] = [];
    second.runBatch = async (changes) => {
      ran.push(...changes);
      return { changes: 1, results: [], commit: "c1" };
    };
    await act(async () => void (await saveValue(note(), "status", null)));
    expect(ran).toEqual([{ kind: "update_props", path: "library/a.md", props: { status: null } }]);
    expect(notice()?.action?.label).toBe("Undo");
  });

  it("renames a property in its notes and views, and back", async () => {
    const before = await schema("task");
    const now = before.properties.map((p) => (p.key === "status" ? { ...p, key: "state" } : p));
    await act(async () => void (await applyChange(before, changeOf(before.properties.map((was, i) => ({ was, now: now[i]! }))))));
    expect(await props("library/a.md")).toEqual({ state: "Doing", due: "2026-10-02" });
    expect((await schema("task")).views[2]).toMatchObject({ filter: [{ key: "state", op: "is", value: "Doing" }], sort: [{ key: "state", dir: "asc" }] });
    expect(notice()?.text).toBe("Renamed “status” to “state” in 2 notes");
    await act(async () => undoLast());
    expect((await props("library/b.md")).status).toBe("Todo");
    expect((await schema("task")).views).toEqual(before.views);
  });

  it("asks before a new type leaves values behind, and changes nothing until then", async () => {
    render(<TagDatabase tag="task" />);
    fireEvent.click(await screen.findByRole("button", { name: "Properties" }));
    fireEvent.click(screen.getByRole("button", { name: /^Edit properties/ }));
    fireEvent.change(screen.getByRole("combobox", { name: "Type of status" }), { target: { value: "number" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save" })));
    expect(await screen.findByText(/^status: 2 notes of 2 have a value that cannot be a number/)).toBeTruthy();
    expect((await schema("task")).properties[0]!.type).toBe("select");
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect((screen.getByRole("combobox", { name: "Type of status" }) as HTMLSelectElement).value).toBe("number");
  });
});

describe("a page made in a view", () => {
  const newPage = () => within(screen.getByRole("toolbar", { name: "View settings" })).getByRole("button", { name: "New page" });

  it("takes the values the filters ask for", async () => {
    render(<TagDatabase tag="task" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Doing" }));
    const known = new Set(useWorkspace.getState().notes.map((n) => n.path));
    await act(async () => fireEvent.click(newPage()));
    await expect.poll(() => useWorkspace.getState().notes.find((n) => !known.has(n.path))?.props).toEqual({ status: "Doing" });
    expect(screen.queryByText(/filters hide/)).toBeNull();
  });

  it("stays in sight with a word why when it still does not match, until the view is left", async () => {
    render(<TagDatabase tag="task" />);
    fireEvent.click(await screen.findByRole("tab", { name: "Open" }));
    await act(async () => fireEvent.click(newPage()));
    expect(await screen.findByText("Showing 1 added page that this view’s filters hide.")).toBeTruthy();
    expect(screen.getByText("The view asks for: due is not empty.")).toBeTruthy();
    expect(screen.getByText("Untitled")).toBeTruthy();
    fireEvent.click(screen.getByRole("tab", { name: "Doing" }));
    fireEvent.click(screen.getByRole("tab", { name: "Open" }));
    expect(screen.queryByText("Untitled")).toBeNull();
  });
});

describe("a tag's new name", () => {
  it("says what follows, then renames the notes and the database, and back", async () => {
    useWorkspace.setState({ place: { view: "tags", path: "#film" } });
    render(<RenameTag />);
    act(() => askToRename("film"));
    cleanup();
    render(<RenameTag />);
    const field = await screen.findByRole("combobox", { name: /^New name/ });
    fireEvent.change(field, { target: { value: "cinema" } });
    expect(await screen.findByText("1 note carries the tag")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Rename everywhere" })));
    await expect.poll(async () => (await vault.read("library/c.md")).meta.tags).toEqual(["cinema"]);
    expect((await schema("cinema")).properties.map((p) => p.key)).toEqual(["status", "year"]);
    expect(notice()?.text).toBe("Renamed #film to #cinema in 1 note");
    await act(async () => undoLast());
    expect((await vault.read("library/c.md")).meta.tags).toEqual(["film"]);
  });

  it("makes two tags one: the button says so, and the staying one gets what it lacks", async () => {
    act(() => askToRename("film"));
    render(<RenameTag />);
    fireEvent.change(await screen.findByRole("combobox", { name: /^New name/ }), { target: { value: "#task" } });
    const button = await screen.findByRole("button", { name: "Merge into #task" });
    expect(within(screen.getByRole("status")).getByText("Both have status, as different types. The one of #task holds, and the notes keep their values")).toBeTruthy();
    await act(async () => fireEvent.click(button));
    await expect.poll(async () => (await schema("task")).properties.map((p) => p.key)).toEqual(["status", "due", "year"]);
    expect((await schema("task")).views.map((v) => v.name)).toEqual(["All", "Open", "Doing", "All 2"]);
    expect((await vault.read("library/c.md")).meta.tags).toEqual(["task"]);

    expect(notice()?.text).toBe("Merged #film into #task in 1 note");
    await act(async () => undoLast());
    expect(notice()?.text).toBe("#film and #task are two tags again");
    expect((await vault.read("library/c.md")).meta.tags).toEqual(["film"]);
    expect((await schema("task")).views.map((v) => v.name)).toEqual(["All", "Open", "Doing"]);
    expect((await schema("film")).properties.map((p) => p.key)).toEqual(["status", "year"]);
  });

  it("leaves two tags one when a note of theirs was written in since", async () => {
    act(() => askToRename("film"));
    render(<RenameTag />);
    fireEvent.change(await screen.findByRole("combobox", { name: /^New name/ }), { target: { value: "task" } });
    const button = await screen.findByRole("button", { name: "Merge into #task" });
    await act(async () => fireEvent.click(button));
    await expect.poll(async () => (await vault.read("library/c.md")).meta.tags).toEqual(["task"]);
    await act(async () => void (await setValue("library/c.md", "year", 1996)));
    await act(async () => undoLast());
    expect(await props("library/c.md")).toMatchObject({ year: 1996 });
    expect((await vault.read("library/c.md")).meta.tags).toEqual(["task"]);
  });
});
