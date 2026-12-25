// A list keeps its order while the pointer or the keyboard is in it, and says what is new all the same.

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { heldOrder, useCalmOrder } from "./calm-order";

afterEach(cleanup);

interface Row {
  id: string;
  says: string;
}
const row = (id: string, says = id): Row => ({ id, says });
const idOf = (item: Row) => item.id;

let drawn: (readonly Row[])[] = [];
let waits = false;

function List({ list, asked }: { list: Row[]; asked?: string }) {
  const { rows, section, waiting } = useCalmOrder(list, idOf, asked);
  drawn.push(rows);
  waits = waiting;
  return (
    <>
      <section ref={section} data-testid="section">
        {rows.map((item) => (
          <button key={item.id}>{item.says}</button>
        ))}
      </section>
      <button>outside</button>
    </>
  );
}

const section = () => screen.getByTestId("section");
const words = () => [...section().children].map((el) => el.textContent);

describe("an order that is held", () => {
  it("keeps the places there were, without what is gone, and puts what is new at the end", () => {
    expect(heldOrder(["a", "b", "c"], ["n", "c", "a"])).toEqual(["a", "c", "n"]);
    expect(heldOrder([], ["a"])).toEqual(["a"]);
  });
});

describe("a section", () => {
  it("takes a new order at once while nobody is in it", () => {
    const { rerender } = render(<List list={[row("a"), row("b")]} />);
    rerender(<List list={[row("b"), row("a")]} />);
    expect(words()).toEqual(["b", "a"]);
  });

  it("keeps its order under the pointer, shows new facts at once, and takes the order as the pointer leaves", () => {
    const { rerender } = render(<List list={[row("a"), row("b"), row("c")]} />);
    fireEvent.pointerEnter(section());
    rerender(<List list={[row("n"), row("c", "c, edited"), row("a")]} />);
    expect(words()).toEqual(["a", "c, edited", "n"]);
    expect(waits).toBe(true);
    fireEvent.pointerLeave(section());
    expect(words()).toEqual(["n", "c, edited", "a"]);
    expect(waits).toBe(false);
  });

  it("keeps its order while the keyboard is in it, also as the focus goes from row to row", () => {
    const { rerender } = render(<List list={[row("a"), row("b")]} />);
    screen.getByRole("button", { name: "a" }).focus();
    screen.getByRole("button", { name: "b" }).focus();
    rerender(<List list={[row("b"), row("a")]} />);
    expect(words()).toEqual(["a", "b"]);
    fireEvent.pointerEnter(section());
    fireEvent.pointerLeave(section());
    expect(words()).toEqual(["a", "b"]);
    fireEvent.focusOut(screen.getByRole("button", { name: "b" }), { relatedTarget: screen.getByRole("button", { name: "outside" }) });
    expect(words()).toEqual(["b", "a"]);
  });

  it("answers another question in its own order, wherever the pointer is", () => {
    const { rerender } = render(<List list={[row("a"), row("b")]} asked="recent" />);
    fireEvent.pointerEnter(section());
    rerender(<List list={[row("b"), row("a")]} asked="name" />);
    expect(words()).toEqual(["b", "a"]);
    rerender(<List list={[row("a"), row("b")]} asked="name" />);
    expect(words()).toEqual(["b", "a"]);
  });

  it("gives the same rows while nothing changed, so that nothing is drawn again", () => {
    const [a, b] = [row("a"), row("b")];
    const { rerender } = render(<List list={[a, b]} />);
    const before = drawn.at(-1);
    rerender(<List list={[a, b]} />);
    fireEvent.pointerEnter(section());
    expect(drawn.at(-1)).toBe(before);
    drawn = [];
  });
});
