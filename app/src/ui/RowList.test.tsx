// The list as a person meets it: the keys act on the current row, rest while
// something else has them, and the pointer opens and picks.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useCallback, useMemo, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { usePrefs } from "../features/workspace/prefs";
import { PickAction, PickBar } from "./PickBar";
import { Row } from "./Row";
import { RowGroup } from "./RowGroup";
import { RowList } from "./RowList";
import { RowWindow } from "./RowWindow";
import { ROW_OPENED, useListField, useListKeys, useListState, type ListOptions } from "./useListKeys";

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

  it("goes on from a row that was opened beside with the button at its icon", () => {
    render(<List />);
    act(() => void screen.getByText("Bee").dispatchEvent(new CustomEvent(ROW_OPENED, { bubbles: true })));
    expect([current(), document.activeElement]).toEqual(["Bee", grid()]);
    key("ArrowDown");
    expect(current()).toBe("Cat");
    expect(onOpen).not.toHaveBeenCalled();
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

  it("opens on a middle click too, and says which button it was", () => {
    render(<List />);
    fireEvent(screen.getByText("Bee"), new MouseEvent("auxclick", { bubbles: true, cancelable: true, button: 1 }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen.mock.calls[0]).toMatchObject(["Bee", { button: 1 }]);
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

describe("a key that is held", () => {
  it("moves on, but acts once, and types nothing into a field that opened", () => {
    const trash = vi.fn();
    render(<List actions={{ trash }} />);
    enter();
    key("ArrowDown");
    key("ArrowDown", { repeat: true });
    expect(current()).toBe("Cat");
    key("Delete");
    key("Delete", { repeat: true });
    expect(trash).toHaveBeenCalledTimes(1);
    key("c");
    expect(key("c", { repeat: true }, screen.getByLabelText("Somewhere else"))).toBe(false);
    expect(onNew).toHaveBeenCalledTimes(1);
  });

  it("Space held for a moment is a glance, and a short press leaves the page open, however late they are heard", () => {
    const onPeek = vi.fn();
    render(<List onPeek={onPeek} />);
    enter();
    /** A press of Space from one moment to another, as the keyboard counted them: here all are heard at once. */
    const space = (from: number, to: number) => {
      for (const [type, timeStamp] of [["keydown", from], ["keyup", to]] as const) {
        const event = new KeyboardEvent(type, { key: " ", bubbles: true, cancelable: true });
        Object.defineProperty(event, "timeStamp", { value: timeStamp });
        fireEvent(grid(), event);
        // Drawing the page beside takes a slow computer its time.
        const until = performance.now() + (type === "keydown" ? 300 : 0);
        while (performance.now() < until);
      }
    };
    space(1000, 1080);
    expect(onPeek.mock.calls).toEqual([["Ant"]]);
    space(2000, 2080);
    expect(onPeek.mock.lastCall).toEqual([null]);
    space(3000, 3400);
    expect(onPeek.mock.calls.slice(2)).toEqual([["Ant"], [null]]);
  });
});

it("a late answer of the view does not take the page beside back to an earlier row", () => {
  vi.useFakeTimers();
  try {
    let beside: string | null = null;
    function Slow() {
      const [peek, setPeek] = useState<string | null>(null);
      beside = peek;
      const onPeek = useCallback((id: string | null) => void setTimeout(() => setPeek(id), 90), []);
      return <List rows={ROWS} peek={peek} onPeek={onPeek} />;
    }
    render(<Slow />);
    enter();
    key(" ");
    for (let i = 0; i < 4; i++) {
      act(() => void vi.advanceTimersByTime(30));
      key("ArrowDown");
    }
    act(() => void vi.advanceTimersByTime(600));
    expect(current()).toBe("e");
    expect(beside).toBe("e");
  } finally {
    vi.useRealTimers();
  }
});
const ROWS = ["a", "b", "c", "d", "e", "f"];

it("Space ticks in a list of to-dos: what is picked, or else the current one", () => {
  const onTick = vi.fn();
  render(<List onTick={onTick} onPeek={vi.fn()} />);
  enter();
  key(" ");
  expect(onTick).toHaveBeenLastCalledWith(["Ant"]);
  key("x");
  key("ArrowDown", { shiftKey: true });
  key(" ");
  expect(onTick).toHaveBeenLastCalledWith(["Ant", "Bee"]);
});

it("the main list answers before it has the focus, and any other only with it", () => {
  const { unmount } = render(<List />);
  key("ArrowDown", {}, document.body);
  expect(current()).toBeUndefined();
  unmount();
  render(<List main />);
  key("ArrowDown", {}, document.body);
  expect(current()).toBe("Ant");
});

describe("the focus", () => {
  it("comes back to the list when the bar goes with the button that had it, and Escape there lets go", () => {
    render(<List />);
    enter();
    key("x");
    const x = screen.getByRole("button", { name: "Let go" });
    x.focus();
    fireEvent.click(x);
    expect(document.activeElement).toBe(grid());
    key("x");
    const again = screen.getByRole("button", { name: /Status/ });
    again.focus();
    key("Escape", {}, again);
    expect(picked()).toEqual([]);
    expect(document.activeElement).toBe(grid());
  });

  it("comes back when a row's own button takes the row to another group, and the row has the keys", () => {
    function Groups() {
      const [done, setDone] = useState<string[]>([]);
      const rows = useMemo(() => [{ id: "todo", items: ["Ant", "Bee", "Cat"].filter((id) => !done.includes(id)) }, { id: "done", items: done }], [done]);
      const keys = useListKeys({ rows });
      return (
        <RowList label="Animals" keys={keys}>
          {rows.map((group) => (
            <RowGroup key={group.id} id={group.id} name={group.id}>
              {group.items.map((id) => (
                <Row key={id} id={id} title={id} mark={<button type="button" onClick={() => setDone([id])}>{`Finish ${id}`}</button>} />
              ))}
            </RowGroup>
          ))}
        </RowList>
      );
    }
    render(<Groups />);
    const finish = screen.getByRole("button", { name: "Finish Bee" });
    finish.focus();
    fireEvent.click(finish);
    expect(document.activeElement).toBe(grid());
    expect(current()).toBe("Bee");
  });
});

it("a field drives a listbox: the current row is named on the field and shown until it is left", () => {
  function Find() {
    const keys = useListKeys({ rows: ["Ant", "Bee"], onOpen });
    return (
      <>
        <input aria-label="Find" {...useListField(keys)} />
        <RowList label="Animals" keys={keys} as="listbox">
          <Row id="Ant" title="Ant" />
          <Row id="Bee" title="Bee" />
        </RowList>
      </>
    );
  }
  render(<Find />);
  const field = screen.getByRole("combobox");
  const list = screen.getByRole("listbox");
  act(() => field.focus());
  key("ArrowDown", {}, field);
  key("ArrowDown", {}, field);
  expect(field.getAttribute("aria-controls")).toBe(list.id);
  expect(field.getAttribute("aria-activedescendant")).toBe(screen.getByRole("option", { selected: true }).id);
  expect(list.hasAttribute("data-led") && list.hasAttribute("data-by-keys")).toBe(true);
  key("Enter", {}, field);
  expect(onOpen.mock.lastCall![0]).toBe("Bee");
  act(() => field.blur());
  expect(list.hasAttribute("data-led")).toBe(false);
});

describe("long lists with a window in each group", () => {
  const ROW = 34;
  const HEAD = 32;
  let view = 340;
  const watchers = new Set<() => void>();
  /** Where things are in a page that is not laid out: rows of one height under each other. */
  const height = (el: Element): number =>
    el.matches(".ui-row") ? ROW : el.matches(".ui-group-head") ? HEAD : (parseFloat((el as HTMLElement).style.paddingTop) || 0) + (parseFloat((el as HTMLElement).style.paddingBottom) || 0) + [...el.children].reduce((sum, c) => sum + height(c), 0);
  const top = (el: Element): number => {
    const parent = el.parentElement;
    if (!parent || el.matches("[data-scroll-root]")) return 0;
    let y = top(parent) + (parseFloat(parent.style.paddingTop) || 0);
    for (let before = el.previousElementSibling; before; before = before.previousElementSibling) y += height(before);
    return y;
  };

  beforeEach(() => {
    view = 340;
    watchers.clear();
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      return { top: top(this), bottom: top(this) + height(this), left: 0, right: 0, width: 0, height: height(this), x: 0, y: top(this) } as DOMRect;
    });
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => view);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private tell: () => void) {
          watchers.add(tell);
        }
        observe() {}
        disconnect() {
          watchers.delete(this.tell);
        }
      },
    );
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const ids = (name: string, n: number) => Array.from({ length: n }, (_, i) => `${name}${i}`);
  const early = ids("a", 120);
  const late = ids("b", 500);
  function Two() {
    const [folded, setFolded] = useState(false);
    const rows = useMemo(() => [{ id: "early", items: early, folded }, { id: "late", items: late }], [folded]);
    const keys = useListKeys({ rows, onFold: (_, shut) => setFolded(shut) });
    return (
      <div data-scroll-root="">
        <RowList label="Animals" keys={keys}>
          {rows.map((group) => (
            <RowGroup key={group.id} id={group.id} name={group.id}>
              <RowWindow ids={group.items}>{(id) => <Row id={id} title={id} />}</RowWindow>
            </RowGroup>
          ))}
        </RowList>
      </div>
    );
  }
  const drawn = (name: string) => document.querySelectorAll(`.ui-row[data-row^="${name}"]`).length;

  it("draws the next group's rows as soon as the one above it is folded", () => {
    render(<Two />);
    expect(drawn("b")).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: /early/ }));
    expect(drawn("a")).toBe(0);
    expect(drawn("b")).toBeGreaterThan(10);
    expect(document.querySelector('[data-row="b0"]')).not.toBeNull();
  });

  it("draws more rows when the pane grows and the window does not", () => {
    render(<Two />);
    const before = drawn("a");
    view = 1200;
    act(() => watchers.forEach((tell) => tell()));
    expect(drawn("a")).toBeGreaterThanOrEqual(before + 20);
  });
});

it("leaves Ctrl+K to the search until rows are picked", () => {
  const all = vi.fn();
  render(<List actions={{ all }} />);
  fireEvent.focus(grid());
  key("ArrowDown");
  expect(key("k", { ctrlKey: true })).toBe(true);
  expect(all).not.toHaveBeenCalled();
  key("x");
  key("k", { ctrlKey: true });
  expect(all).toHaveBeenCalledTimes(1);
});
