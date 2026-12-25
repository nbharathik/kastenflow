// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { change } from "../model/change";
import type { WidgetHost } from "./host";
import { WidgetView } from "./WidgetView";

const drawn = vi.hoisted(() => ({ text: 0, breaks: false }));
vi.mock("./parts/Counter", () => ({
  CounterPart: () => {
    if (drawn.breaks) throw new Error("broken");
    drawn.text++;
    return <p>Counter</p>;
  },
}));

beforeEach(() => Object.assign(drawn, { text: 0, breaks: false }));
afterEach(cleanup);

/** A host that writes nothing by itself, to see what the widget shows before it comes back. */
function hostOf(source: string, editable = true) {
  let text = source;
  const host: WidgetHost = {
    place: "page",
    editable,
    pagePath: null,
    pageBody: () => "",
    source: () => text,
    change: vi.fn((path, changes) => void (text = change(text, path, changes))),
    replace: vi.fn((next: string) => void (text = next)),
  };
  return host;
}

const CALC = "box: Sums\n- slider: Price\n  value: 20\n- counter: Apart\n- field: Count\n  value: 2\n- sum: Total\n  formula: price * count\n";

describe("a widget", () => {
  it("shows a slider's change in the sum in the same drawing, and sends gathered changes", () => {
    const host = hostOf(CALC);
    render(<WidgetView source={CALC} host={host} />);
    expect(screen.getByText("40")).toBeTruthy();
    const before = drawn.text;
    fireEvent.change(screen.getByRole("slider"), { target: { value: "35" } });
    expect(screen.getByText("70")).toBeTruthy();
    expect(host.change).toHaveBeenCalledExactlyOnceWith([0], { value: "35" }, { gather: true });
    // A part that uses nothing of it is not drawn again.
    expect(drawn.text).toBe(before);
  });

  it("is not set back by an answer to an earlier change", () => {
    const host = hostOf(CALC);
    const view = render(<WidgetView source={CALC} host={host} />);
    const slider = screen.getByRole<HTMLInputElement>("slider");
    fireEvent.change(slider, { target: { value: "35" } });
    const early = host.source();
    fireEvent.change(slider, { target: { value: "50" } });
    view.rerender(<WidgetView source={early} host={host} />);
    expect(slider.value).toBe("50");
    view.rerender(<WidgetView source={host.source()} host={host} />);
    // What comes from elsewhere counts, an undo among it.
    view.rerender(<WidgetView source={CALC} host={host} />);
    expect(slider.value).toBe("20");
  });

  it("writes every letter of a field at once, so that a closed page loses nothing", () => {
    const host = hostOf(CALC);
    const view = render(<WidgetView source={CALC} host={host} />);
    fireEvent.change(screen.getByLabelText("Count"), { target: { value: "3." } });
    view.unmount();
    expect(host.source()).toContain("value: 3.\n");
  });

  it("reads a number as people write it and steps it with the arrows", () => {
    const source = "field: Amount\nvalue: 1,250.50";
    const host = hostOf(source);
    render(<WidgetView source={source} host={host} />);
    fireEvent.keyDown(screen.getByLabelText("Amount"), { key: "ArrowUp" });
    expect(host.source()).toBe("field: Amount\nvalue: 1251.5");
  });

  it("types a slider's number in", () => {
    const host = hostOf(CALC);
    render(<WidgetView source={CALC} host={host} />);
    fireEvent.click(screen.getByRole("button", { name: /Price: 20/ }));
    const field = screen.getByRole("textbox", { name: "Price" });
    fireEvent.change(field, { target: { value: "400" } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(host.source()).toContain("value: 100");
    expect(host.change).toHaveBeenCalledOnce();
  });

  it("shows an unknown kind as its text and an unknown setting as a quiet line", () => {
    const { container, rerender } = render(<WidgetView source={"box: Two\n- hologram: Later\n  depth: 3\n- text: The rest"} host={hostOf("")} />);
    expect(container.querySelector("pre")?.textContent).toBe("hologram: Later\ndepth: 3");
    expect(screen.getByText("The rest")).toBeTruthy();
    expect(container.querySelector(".kasten-w-problem")?.classList.contains("is-shown")).toBe(true);
    rerender(<WidgetView source={"text: Words\ncolour: red"} host={hostOf("")} />);
    expect(container.querySelector(".kasten-w-problem")?.textContent).toContain("colour");
    expect(container.querySelector(".kasten-w-problem")?.classList.contains("is-shown")).toBe(false);
  });

  it("shows what cannot be drawn as its text, with why", () => {
    const { container } = render(<WidgetView source={"text: Words\nversion: 9"} host={hostOf("")} />);
    expect(container.querySelector("pre")?.textContent).toBe("text: Words\nversion: 9");
    expect(screen.getByText(/newer version/)).toBeTruthy();
  });

  it("lives on when one part breaks", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    drawn.breaks = true;
    render(<WidgetView source={CALC} host={hostOf(CALC)} />);
    expect(screen.getByText("This part could not be drawn")).toBeTruthy();
    expect(screen.getByText("40")).toBeTruthy();
    quiet.mockRestore();
  });

  it("changes nothing where it is only looked at", () => {
    const host = hostOf("steps: Trip\nstep: Pack", false);
    render(<WidgetView source={"steps: Trip\nstep: Pack"} host={host} />);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(host.change).not.toHaveBeenCalled();
  });
});

describe("the parts", () => {
  it("ticks steps with the keys and says how many are done", () => {
    const source = "steps: Trip\nstep: Book\nstep: Pack\nstep: Go\ndone: 1";
    const host = hostOf(source);
    render(<WidgetView source={source} host={host} />);
    const [first, second, third] = screen.getAllByRole("checkbox");
    act(() => first!.focus());
    fireEvent.keyDown(first!, { key: "End" });
    expect(document.activeElement).toBe(third);
    fireEvent.keyDown(third!, { key: " " });
    expect(screen.getByText("2 of 3")).toBeTruthy();
    expect(host.source()).toContain("done: 1, 3");
    expect([first, second, third].map((step) => step!.tabIndex)).toEqual([-1, -1, 0]);
  });

  it("opens a tab without writing it, and counts what stands in the others", () => {
    const source = "box\n- tabs\n  - slider: Price\n    value: 20\n  - text: Second\n- sum: Twice\n  formula: price * 2";
    const host = hostOf(source);
    render(<WidgetView source={source} host={host} />);
    fireEvent.click(screen.getByRole("tab", { name: "Second" }));
    expect(screen.getByRole("tab", { name: "Second" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("40")).toBeTruthy();
    expect(host.change).not.toHaveBeenCalled();
  });

  it("fills the widget's values into words, and picks an option", () => {
    const source = "box\n- choice: Unit\n  option: Mile = 2\n  option: Yard = 3\n- field: Length\n  value: 4\n- sum: Total\n  formula: length * unit\n- text: It is **{total}** long";
    const host = hostOf(source);
    render(<WidgetView source={source} host={host} />);
    fireEvent.click(screen.getByRole("radio", { name: "Yard" }));
    expect(host.change).toHaveBeenCalledWith([0], { value: "Yard" }, undefined);
    expect(screen.getAllByText("12").map((el) => el.tagName)).toContain("STRONG");
  });

  it("works out a table's columns with values from outside it, and again when they change", () => {
    const source = "box: Costs\n- slider: Rate\n  value: 2\n- table: Items\n  columns: What | Price\n  row: Tent | 10\n  row: Cup | 30\n  calc: Cost = price * rate\n  calc: Share = price / sum(items.price)\n";
    render(<WidgetView source={source} host={hostOf(source)} />);
    expect(screen.getByText("60")).toBeTruthy();
    expect(screen.getByText("0.75")).toBeTruthy();
    fireEvent.change(screen.getByRole("slider"), { target: { value: "5" } });
    expect(screen.getByText("150")).toBeTruthy();
  });

  it("comes to rest when a table of the page works with a sum of itself", async () => {
    const source = "box\n- table: Items\n  table: 1\n  calc: More = price + total\n- sum: Total\n  formula: sum(items.more)\n";
    const host = { ...hostOf(source), pageBody: () => "| What | Price |\n|---|---|\n| Tent | 7 |\n" };
    render(<WidgetView source={source} host={host} />);
    expect(await screen.findByText("Tent")).toBeTruthy();
  });
});
