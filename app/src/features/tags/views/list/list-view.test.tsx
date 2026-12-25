import { act, cleanup, createEvent, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NOTE_DRAG } from "../../../workspace/drag";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { useTags } from "../../store";
import type { TagView } from "../../../../lib/vault/types";
import { schemaOf } from "../../../panel/properties/schemas";
import { applyView, notesWith, viewsOf } from "../../model";
import { TagDropZone } from "../../TagDropZone";
import { GalleryView } from "../GalleryView";
import { ListView } from "../ListView";
import { titlesIn } from "./use-typing";

afterEach(cleanup);

const page = (id: string, title: string, props: string) => `---\nid: ${id}\ntitle: ${title}\ntags: [task]\nprops:\n${props}---\nText\n`;
const FILES = {
  "library/intro.md": page("n-intro", "Write intro", "  status: Doing\n  due: 2026-10-02\n"),
  "library/flights.md": page("n-flights", "Book flights", "  status: Todo\n  points: 5\n"),
  "library/budget.md": page("n-budget", "Plan budget", "  status: Done\n"),
};
const yaml = (view: string) => `name: task\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\n  - {key: due, type: date}\nviews:\n  - ${view}\n`;

/** The tag's first view as its database shows it. */
function Shown() {
  const schema = schemaOf(useTags((s) => s.schemas), "task") ?? null;
  const notes = useWorkspace((s) => s.notes);
  const view: TagView = viewsOf(schema)[0]!;
  const View = view.type === "gallery" ? GalleryView : ListView;
  return (
    <TagDropZone tag="task" onDrop={() => {}}>
      <View tag="task" schema={schema} view={view} notes={applyView(notesWith(notes, "task"), view, schema)} onChange={() => {}} />
    </TagDropZone>
  );
}

async function open(view: string) {
  localStorage.clear();
  const vault = new MemoryVault({ "tags/task.yaml": yaml(view), ...FILES });
  useTags.setState({ schemas: null });
  useWorkspace.setState({ place: { view: "tags", path: "#task" }, toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useTags.getState().load();
  render(<Shown />);
  await act(async () => {});
  return { vault, grid: await screen.findByRole("grid") };
}

const names = (grid: HTMLElement) => within(grid).queryAllByRole("checkbox").map((box) => box.getAttribute("aria-label")!.slice("Pick ".length));
const field = (name: string | RegExp = /^Title of a new page/) => screen.getByRole<HTMLInputElement>("textbox", { name });
const type = (title: string) => {
  fireEvent.change(field(), { target: { value: title } });
  fireEvent.keyDown(field(), { key: "Enter" });
};

describe.each([["list"], ["gallery"]])("new pages typed into a %s", (kind) => {
  it("makes several in a row by keyboard alone, in the order typed, and Esc closes the field", async () => {
    const { vault, grid } = await open(`{name: Rows, type: ${kind}, columns: []}`);
    grid.focus();
    fireEvent.keyDown(grid, { key: "c" });
    expect(document.activeElement).toBe(field());
    for (const title of ["Zebra", "Apple", "Mango"]) {
      type(title);
      expect(field().value).toBe("");
      // It shows before the vault has it.
      expect(within(grid).getAllByText(title).length).toBeGreaterThan(0);
    }
    await waitFor(() => expect(names(grid)).toEqual(["Book flights", "Plan budget", "Write intro", "Zebra", "Apple", "Mango"]));
    expect(document.activeElement).toBe(field());
    fireEvent.keyDown(field(), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: /new page/ })).toBeNull();
    expect(document.activeElement).toBe(grid);
    // Now they go to their places.
    expect(names(grid)).toEqual(["Apple", "Book flights", "Mango", "Plan budget", "Write intro", "Zebra"]);
    expect((await vault.list()).filter((n) => n.tags.includes("task"))).toHaveLength(6);
  });

  it("gives the words back when the vault refuses", async () => {
    const { vault, grid } = await open(`{name: Rows, type: ${kind}, columns: []}`);
    vault.create = vi.fn(async () => {
      throw new Error("The disk is full");
    });
    fireEvent.click(within(grid).getByRole("button", { name: "New page" }));
    type("Precious words");
    await waitFor(() => expect(field().value).toBe("Precious words"));
    // Other words are in the field by then: the refused ones stay above it.
    fireEvent.keyDown(field(), { key: "Enter" });
    fireEvent.change(field(), { target: { value: "More" } });
    expect(await within(grid).findByRole("button", { name: "Try again" })).toBeTruthy();
    expect(within(grid).getByText("Precious words")).toBeTruthy();
    expect(field().value).toBe("More");
  });
});

describe("a grouped list", () => {
  it("makes a page with the group's value, and folds", async () => {
    const { vault, grid } = await open("{name: Rows, type: list, columns: [], group_by: status}");
    fireEvent.click(within(grid).getAllByRole("button", { name: "New page in Doing" })[0]!);
    type("Third");
    await waitFor(async () => expect((await vault.list()).find((n) => n.title === "Third")?.props.status).toBe("Doing"));
    fireEvent.click(within(grid).getByRole("button", { name: /^Doing/, expanded: true }));
    expect(names(grid)).toEqual(["Book flights", "Plan budget"]);
  });

  it("gives a page dragged into a group its value and leaves its others, and does not add its tag again", async () => {
    const { vault, grid } = await open("{name: Rows, type: list, columns: [], group_by: status}");
    const row = (title: string) => within(grid).getByText(title).closest<HTMLElement>("[data-row]")!;
    const data = new Map<string, string>();
    const dataTransfer = { setData: (k: string, v: string) => data.set(k, v), getData: (k: string) => data.get(k) ?? "", get types() { return [...data.keys()]; }, dropEffect: "", effectAllowed: "" };
    const send = (el: HTMLElement, name: "dragStart" | "dragOver" | "drop") => {
      const event = createEvent[name](el, { dataTransfer });
      fireEvent(el, event);
      return event;
    };
    send(row("Book flights"), "dragStart");
    expect(data.get(NOTE_DRAG)).toBe("library/flights.md");
    expect(send(row("Plan budget"), "dragOver").defaultPrevented).toBe(true);
    send(row("Plan budget"), "drop");
    await waitFor(async () => expect((await vault.read("library/flights.md")).meta.props).toEqual({ status: "Done", points: 5 }));
    expect(useWorkspace.getState().toasts.at(-1)).toMatchObject({ text: "Moved “Book flights” to Done", action: { label: "Undo" } });
    // The database around it did not take it for a page to add.
    expect(screen.queryByText(/Add tag/)).toBeNull();
  });
});

describe("a list", () => {
  it("shows a new view's pages without their properties, and the chosen ones as facts, the date last", async () => {
    const { grid } = await open("{name: Rows, type: list, columns: [due, status]}");
    const facts = [...within(grid).getByText("Write intro").closest("[data-row]")!.querySelectorAll(".kasten-value")].map((el) => el.textContent);
    expect(facts[0]).toBe("Doing");
    expect(facts[1]).toMatch(/2026/);
  });

  it("reads pasted lines as titles", () => {
    expect(titlesIn("- One\n* [ ] Two\n\n3. Three\r\n  Four - five ")).toEqual(["One", "Two", "Three", "Four - five"]);
  });
});
