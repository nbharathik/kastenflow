import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SideEdge } from "./SideEdge";

// A list of 300 px beside a page of 700: the list is given its width as the browser would.
const ROOM = 1000;
const USUAL = 300;
const REST = 400;

/** What `clamp(min, wide, 100% - rest)` comes to in the room. */
function widthOf(panel: HTMLElement): number {
  const [min, wide, rest] = [...panel.style.getPropertyValue("--side-notes").matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
  return min === undefined ? USUAL : Math.max(min, Math.min(wide!, ROOM - rest!));
}

let resized: (() => void)[] = [];

beforeEach(() => {
  localStorage.clear();
  resized = [];
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly tell: () => void) {}
      observe() {
        resized.push(this.tell);
      }
      disconnect() {
        resized = resized.filter((one) => one !== this.tell);
      }
    },
  );
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(function (this: HTMLElement) {
    return this.dataset.testid === "panel" ? widthOf(this) : 0;
  });
  vi.spyOn(Element.prototype, "clientWidth", "get").mockImplementation(function (this: Element) {
    return this.tagName === "MAIN" ? ROOM - widthOf(screen.getAllByTestId("panel")[0]!) : 0;
  });
});

afterEach(async () => {
  // The usual width again, for the next test.
  const handle = screen.queryAllByRole("separator")[0];
  if (handle) await act(async () => fireEvent.doubleClick(handle));
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function View() {
  return (
    <div style={{ display: "flex" }}>
      <aside data-testid="panel" style={{ position: "relative" }}>
        <SideEdge of="notes" label="Resize the list" edge="right" min={200} max={800} rest={REST} />
      </aside>
      <main style={{ flexGrow: 1 }} />
    </div>
  );
}

const panel = () => screen.getAllByTestId("panel")[0]!;
const handle = () => screen.getAllByRole("separator", { name: "Resize the list" })[0]!;
const measured = () => act(async () => resized.forEach((tell) => tell()));
const kept = () => JSON.parse(localStorage.getItem("kasten.sides") ?? "{}") as Record<string, number>;

async function drag(from: number, to: number) {
  await act(async () => fireEvent.pointerDown(handle(), { button: 0, clientX: from, pointerId: 1 }));
  await act(async () => fireEvent.pointerMove(handle(), { clientX: to, pointerId: 1 }));
}
const letGo = () => act(async () => fireEvent.pointerUp(handle(), { pointerId: 1 }));

describe("SideEdge", () => {
  it("starts from the width the panel has by its styles, and keeps the one it is dragged to", async () => {
    render(<View />);
    await measured();
    expect(handle().getAttribute("aria-valuenow")).toBe("300");
    expect(panel().style.getPropertyValue("--side-notes")).toBe("");
    await drag(300, 420);
    expect(widthOf(panel())).toBe(420);
    expect(kept()).toEqual({});
    await letGo();
    expect(kept()).toEqual({ notes: 420 });
  });

  it("leaves what stands beside it its room", async () => {
    render(<View />);
    await measured();
    await drag(300, 900);
    await letGo();
    expect(widthOf(panel())).toBe(ROOM - REST);
    expect(kept()).toEqual({ notes: ROOM - REST });
  });

  it("has its usual width again after a double-click, and keeps none for a press or for Escape", async () => {
    render(<View />);
    await measured();
    await drag(300, 420);
    await act(async () => fireEvent.keyDown(document.body, { key: "Escape" }));
    expect(panel().style.getPropertyValue("--side-notes")).toBe("");
    await act(async () => fireEvent.pointerDown(handle(), { button: 0, clientX: 300, pointerId: 1 }));
    await letGo();
    expect(kept()).toEqual({});
    await act(async () => fireEvent.keyDown(handle(), { key: "ArrowRight" }));
    expect(kept()).toEqual({ notes: 316 });
    await act(async () => fireEvent.doubleClick(handle()));
    expect(panel().style.getPropertyValue("--side-notes")).toBe("");
    expect(kept()).toEqual({});
  });

  it("is as wide in every place the panel stands, and leaves the widths of others", async () => {
    localStorage.setItem("kasten.sides", JSON.stringify({ other: 250 }));
    render(
      <>
        <View />
        <View />
      </>,
    );
    await measured();
    await act(async () => fireEvent.keyDown(handle(), { key: "ArrowRight", shiftKey: true }));
    expect(screen.getAllByTestId("panel").map(widthOf)).toEqual([364, 364]);
    expect(kept()).toEqual({ notes: 364, other: 250 });
  });
});
