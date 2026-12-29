// "New column" at the end of a board: an option more for the select it groups by.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";

import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { undoLast } from "../../../workspace/undo";
import { useTags } from "../../store";
import { TagDatabase } from "../../TagDatabase";
import { withColumn } from "./model";

const note = (title: string, props = "") => `---\nid: ${title}\ntitle: ${title}\ntags: [trip]\n${props}---\n${title}.\n`;

let vault: MemoryVault;
const options = async () => (await vault.tagSchemas()).find((s) => s.name === "trip")!.properties[0]!.options;
const columns = () => screen.getAllByRole("rowgroup").map((c) => [c.getAttribute("aria-label"), c.hasAttribute("data-refuses")]);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault({
    "tags/trip.yaml": "name: trip\nproperties:\n  - {key: Stage, type: select, options: []}\nviews:\n  - {name: Board, type: kanban, group_by: Stage}\n",
    "library/a.md": note("Alpha", "props:\n  Stage: Booked\n"),
    "library/b.md": note("Beta"),
  });
  useTags.setState({ schemas: null });
  useWorkspace.setState({ place: { view: "tags" }, toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useTags.getState().load();
  render(<TagDatabase tag="trip" />);
});
afterEach(cleanup);

it("adds columns one after the other, keeps the one the cards made, and Undo takes the last back", async () => {
  expect(columns()).toEqual([["No Stage", false], ["Booked", false]]);
  fireEvent.click(screen.getByRole("button", { name: "New column" }));
  const field = screen.getByRole("textbox", { name: "Name of a new column for Stage" }) as HTMLInputElement;
  const add = async (name: string) => {
    fireEvent.change(field, { target: { value: name } });
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
  };
  await add(" Idea ");
  await waitFor(() => expect(columns()).toEqual([["No Stage", false], ["Booked", false], ["Idea", false]]));
  expect(field.value).toBe("");
  await add("idea");
  expect(await options()).toEqual(["Booked", "Idea"]);
  await add("Gone");
  await waitFor(async () => expect(await options()).toEqual(["Booked", "Idea", "Gone"]));
  await act(async () => void (await undoLast()));
  expect(await options()).toEqual(["Booked", "Idea"]);
  fireEvent.keyDown(field, { key: "Escape" });
  expect(screen.getByRole("button", { name: "New column" })).toBeTruthy();
});

it("a list that has options gets the new one only", () => {
  const defs = [{ key: "s", type: "select", options: ["A"] }];
  expect(withColumn(defs, "s", ["A", "Odd"], "B")).toEqual([{ ...defs[0], options: ["A", "B"] }]);
  expect(withColumn(defs, "s", ["A"], "a")).toBeNull();
});
