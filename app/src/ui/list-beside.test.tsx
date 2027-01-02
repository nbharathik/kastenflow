// A page open beside a list belongs to the person who reads or writes in it: its
// new name, or a change that takes its row out of the list, never closes it.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { rowsWent } from "../features/workspace/went";
import { Row } from "./Row";
import { RowList } from "./RowList";
import { useListKeys } from "./useListKeys";

const onPeek = vi.fn();
const ROWS = ["a.md", "b.md", "c.md"];

/** A list with the page `beside` it open, as the side peek draws it. */
function List({ rows, beside = null }: { rows: string[]; beside?: string | null }) {
  const keys = useListKeys({ rows, peek: beside, onPeek });
  return (
    <>
      <RowList label="Pages" keys={keys}>
        {rows.map((id) => (
          <Row key={id} id={id} title={id} />
        ))}
      </RowList>
      {beside === null ? null : (
        <aside className="kasten-peek-side">
          <textarea aria-label="The page beside" />
        </aside>
      )}
    </>
  );
}

const grid = () => screen.getByRole("grid");
/** A page that is to open beside is said once the keys have rested a moment. */
const said = (id: string) => waitFor(() => expect(onPeek.mock.lastCall).toEqual([id]));
const rested = () => act(() => new Promise<void>((done) => setTimeout(done, 250)));
/** Opens the second row's page beside with the keys, as Space does. */
const openSecond = async () => {
  const view = render(<List rows={ROWS} />);
  grid().focus();
  for (const key of ["Home", "ArrowDown", " "]) fireEvent.keyDown(grid(), { key });
  await said("b.md");
  view.rerender(<List rows={ROWS} beside="b.md" />);
  onPeek.mockClear();
  return view;
};

beforeEach(() => void onPeek.mockClear());
afterEach(cleanup);

describe("the page open beside a list", () => {
  it("stays open when it gets another name, wherever that puts its row", async () => {
    // A new page: the view opened it, the keys were never in the list.
    const view = render(<List rows={ROWS} beside="b.md" />);
    screen.getByLabelText("The page beside").focus();
    // Its file is named after its first title: the list hears of the new row, then the peek follows.
    rowsWent(new Map([["b.md", "z.md"]]));
    view.rerender(<List rows={["a.md", "c.md", "z.md"]} beside="b.md" />);
    view.rerender(<List rows={["a.md", "c.md", "z.md"]} beside="z.md" />);
    await rested();
    expect(onPeek.mock.calls.filter(([id]) => id !== "z.md")).toEqual([]);
    expect(document.activeElement).toBe(screen.getByLabelText("The page beside"));
  });

  it("stays open when what is done in it takes its row out of the list", async () => {
    const view = await openSecond();
    screen.getByLabelText("The page beside").focus();
    view.rerender(<List rows={["a.md", "c.md"]} beside="b.md" />);
    // The button that did it may be gone, and with it the focus.
    act(() => screen.getByLabelText("The page beside").blur());
    view.rerender(<List rows={["a.md"]} beside="b.md" />);
    await rested();
    expect(onPeek).not.toHaveBeenCalled();
    // The list's own keys still open another one.
    grid().focus();
    fireEvent.keyDown(grid(), { key: "Home" });
    fireEvent.keyDown(grid(), { key: " " });
    await said("a.md");
  });

  it("is the next row's when the list's own keys took its row away", async () => {
    const view = await openSecond();
    expect(document.activeElement).toBe(grid());
    view.rerender(<List rows={["a.md", "c.md"]} beside="b.md" />);
    await said("c.md");
  });
});
