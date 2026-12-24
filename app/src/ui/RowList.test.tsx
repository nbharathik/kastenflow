// The list as a person meets it: the keys act on the current row, rest while
// something else has them, and the pointer opens and picks.

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefs } from "../features/workspace/prefs";
import { PickAction, PickBar } from "./PickBar";
import { Row } from "./Row";
import { RowGroup } from "./RowGroup";
import { RowList } from "./RowList";
import { useListKeys, useListState, type ListOptions } from "./useListKeys";

const onOpen = vi.fn();
const onNew = vi.fn();
const status = vi.fn();

function List({ rows = ["Ant", "Bee", "Cat"], ...options }: Partial<ListOptions>) {
  const keys = useListKeys({ rows, pickable: true, onOpen, onNew, actions: { status }, textOf: (id) => id, ...options });
  const count = useListState(keys, (s) => s.picked.size);
  return (
    <>
      <input aria-label="Somewhere else" />
      <RowList label="Animals" keys={keys}>
        {(rows as string[]).map((id) => (
          <Row key={id} id={id} title={id} actions={<button type="button">More</button>} />
        ))}
      </RowList>
      <PickBar label="Picked animals" count={count} onClear={keys.clear}>
        <PickAction label="Status" keys="S" onPress={() => status(keys.subjects())} />
      </PickBar>
    </>
  );
}

const grid = () => screen.getByRole("grid");
const key = (name: string, init: KeyboardEventInit = {}, on: Element = grid()) => fireEvent.keyDown(on, { key: name, ...init });
const current = () => document.getElementById(grid().getAttribute("aria-activedescendant") ?? "")?.dataset.row;
/** Into the list and onto its first row, as Tab does. */
const enter = () => {
  grid().focus();
  key("Home");
};
const picked = () => screen.queryAllByRole("row", { selected: true }).map((row) => row.dataset.row);

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  usePrefs.setState({ singleKeys: true });
});

describe("RowList", () => {
  it("names the current row, opens it, and keeps the focus on itself", () => {
    render(<List />);
    enter();
    key("j");
    expect(current()).toBe("Bee");
    key("Enter");
    expect(onOpen.mock.calls[0]![0]).toBe("Bee");
    expect(document.activeElement).toBe(grid());
  });

  it("picks with X and Shift, says how many, acts on them and lets go", async () => {
    render(<List />);
    enter();
    key("x");
    key("ArrowDown", { shiftKey: true });
    expect(picked()).toEqual(["Ant", "Bee"]);
    await waitFor(() => expect(screen.getByRole("status").textContent).toBe("2 picked"));
    key("s");
    expect(status).toHaveBeenLastCalledWith(["Ant", "Bee"]);
    fireEvent.click(within(screen.getByRole("toolbar")).getByRole("button", { name: "Let go" }));
    expect(picked()).toEqual([]);
    expect(screen.queryByRole("toolbar", { name: "Picked animals" })).toBeNull();
  });

  it("does nothing while a field has the focus or something else took the key", () => {
    render(<List />);
    const field = screen.getByLabelText("Somewhere else");
    field.focus();
    key("c", {}, field);
    key("ArrowDown", {}, field);
    expect(onNew).not.toHaveBeenCalled();
    expect(current()).toBeUndefined();
  });

  it("jumps to a name instead when single letters are off", () => {
    usePrefs.setState({ singleKeys: false });
    render(<List />);
    grid().focus();
    key("c");
    expect(onNew).not.toHaveBeenCalled();
    expect(current()).toBe("Cat");
  });

  it("opens on a click, picks on its checkbox, and leaves a row's buttons their own click", () => {
    render(<List />);
    const row = screen.getByRole("row", { name: /Bee/ });
    fireEvent.click(within(row).getByText("More"));
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole("checkbox"));
    expect(picked()).toEqual(["Bee"]);
    fireEvent.click(within(row).getByText("Bee"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});

it("a group folds from its header and by the arrows", () => {
  const onFold = vi.fn();
  function Groups() {
    const keys = useListKeys({ rows: [{ id: "todo", items: ["Ant"] }], onFold });
    return (
      <RowList label="Animals" keys={keys}>
        <RowGroup id="todo" name="To do">
          <Row id="Ant" title="Ant" />
        </RowGroup>
      </RowList>
    );
  }
  render(<Groups />);
  fireEvent.click(screen.getByRole("button", { name: /To do/, expanded: true }));
  expect(onFold).toHaveBeenLastCalledWith("todo", true);
  enter();
  key("ArrowLeft");
  key("ArrowLeft");
  expect(onFold).toHaveBeenCalledTimes(2);
});
