// Where the keyboard's place goes when what had it is gone: back to what opened a menu, or to the next row.

import { act, cleanup, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it } from "vitest";

import { Menu } from "../shell/Menu";
import { Modal } from "./Modal";
import { keepPlaceInLists, placeOf, returnFrom, returnTo } from "./place";

afterEach(cleanup);

function Rows({ rows }: { rows: string[] }) {
  return (
    <ul>
      {rows.map((row) => (
        <li key={row}>
          <button>{row}</button>
        </li>
      ))}
    </ul>
  );
}

describe("the keyboard's place", () => {
  it("goes to the row after one that is gone, or before it at the end", () => {
    const { rerender } = render(<Rows rows={["one", "two", "three"]} />);
    const second = placeOf(screen.getByRole("button", { name: "two" }));
    const last = placeOf(screen.getByRole("button", { name: "three" }));
    rerender(<Rows rows={["one", "three"]} />);
    returnTo(second);
    expect(document.activeElement?.textContent).toBe("three");
    rerender(<Rows rows={["one"]} />);
    returnTo(last);
    expect(document.activeElement?.textContent).toBe("one");
  });

  it("goes to the list itself when its rows take no focus and their buttons hide", () => {
    render(
      <div role="tree" tabIndex={0} aria-label="Pages">
        <div role="presentation">
          <div role="treeitem">
            <button>More</button>
          </div>
        </div>
      </div>,
    );
    const more = screen.getByRole("button", { name: "More" });
    const place = placeOf(more);
    more.setAttribute("disabled", "");
    expect(returnTo(place)).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("tree"));
  });

  it("closes to the pane that is in use now, not back to the one a menu was opened in", () => {
    const pane = (name: string, used: boolean) => (
      <section data-pane-id={name} className={used ? "is-focused" : ""}>
        <button role="tab" aria-selected="true">{`${name} tab`}</button>
        <button>{`${name} menu`}</button>
      </section>
    );
    const both = (used: string) => [pane("left", used === "left"), pane("right", used === "right")].map((one, i) => <div key={i}>{one}</div>);
    const { rerender } = render(<>{both("left")}</>);
    const place = placeOf(screen.getByRole("button", { name: "left menu" }));
    returnFrom(place);
    expect(document.activeElement?.textContent).toBe("left menu");
    rerender(<>{both("right")}</>);
    returnFrom(place);
    expect(document.activeElement?.textContent).toBe("right tab");
  });

  it("puts the caret back where it was in a text", () => {
    render(<div data-testid="text" tabIndex={0} />);
    const text = screen.getByTestId("text");
    text.textContent = "Some words";
    // jsdom has no contentEditable of its own.
    Object.defineProperty(text, "isContentEditable", { value: true });
    text.focus();
    getSelection()!.collapse(text.firstChild, 5);
    const place = placeOf(text);
    // What a browser does as the text is left and given the focus again.
    text.blur();
    getSelection()!.collapse(text.firstChild, 0);
    returnTo(place);
    expect(document.activeElement).toBe(text);
    expect(getSelection()!.anchorOffset).toBe(5);
  });

  it("is kept as a list loses the row that has it", async () => {
    const stop = keepPlaceInLists();
    const { rerender } = render(<Rows rows={["one", "two", "three"]} />);
    act(() => screen.getByRole("button", { name: "two" }).focus());
    await act(async () => rerender(<Rows rows={["one", "three"]} />));
    expect(document.activeElement?.textContent).toBe("three");
    stop();
  });

  it("goes back to the menu's button from a dialog that the menu opened", async () => {
    function App() {
      const [asking, setAsking] = useState(false);
      return (
        <>
          <Menu label="More" items={[{ label: "Delete", onSelect: () => setAsking(true) }]}>
            …
          </Menu>
          {asking && (
            <Modal label="Sure" onClose={() => setAsking(false)}>
              <button autoFocus onClick={() => setAsking(false)}>
                Cancel
              </button>
            </Modal>
          )}
        </>
      );
    }
    render(<App />);
    const more = screen.getByRole("button", { name: "More" });
    await act(async () => more.click());
    await act(async () => screen.getByRole("menuitem", { name: "Delete" }).click());
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => screen.getByRole("button", { name: "Cancel" }).click());
    expect(document.activeElement).toBe(more);
  });
});
