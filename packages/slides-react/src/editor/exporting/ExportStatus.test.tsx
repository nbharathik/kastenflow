import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { EditorUi } from "../ui-state.ts";
import { ExportStatus } from "./ExportStatus.tsx";
import type { RunningExport } from "./watch.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function setup() {
  const ui = new EditorUi();
  render(
    <div className="ks-editor">
      <ExportStatus ui={ui} />
      <div className="ks-stage" tabIndex={-1} />
    </div>,
  );
  const show = (now: RunningExport | null) => act(() => ui.exporting.show(now));
  return { show, cancel: vi.fn() };
}

/** Time goes by, a little at a time: what a timer sets off is drawn before the next one is due. */
const pass = (ms: number) => {
  for (let gone = 0; gone < ms; gone += 10) act(() => vi.advanceTimersByTime(10));
};
const bar = () => screen.queryByRole("progressbar");
const said = () => document.querySelector("[aria-live]")?.textContent;

describe("the file that is being made, in the top bar", () => {
  it("is never seen for one that is ready before a person would wonder", () => {
    const { show, cancel } = setup();
    show({ doing: "Drawing the slides", done: 1, total: 2, cancel });
    pass(150);
    show(null);
    pass(1000);
    expect(bar()).toBeNull();
    expect(said()).toBe("");
  });

  it("says what is done and how far it is, aloud only once, and is cancelled with its cross", () => {
    const { show, cancel } = setup();
    show({ doing: "Drawing the slides", done: 1, total: 40, cancel });
    pass(200);
    const once = said();
    expect(once).not.toBe("");
    show({ doing: "Drawing the slides", done: 12, total: 40, cancel });
    expect(bar()?.getAttribute("aria-label")).toBe("Drawing the slides");
    expect(bar()?.getAttribute("aria-valuetext")).toBe("12 of 40");
    expect(document.querySelector(".ks-export-words")?.textContent).toBe("Drawing the slides12 of 40");
    expect(said()).toBe(once);

    const cross = screen.getByRole("button", { name: "Cancel the export" }) as HTMLButtonElement;
    fireEvent.click(cross);
    expect(cancel).toHaveBeenCalledTimes(1);

    // How long the last part takes cannot be counted, and it cannot be stopped any more once the file is being saved.
    cross.focus();
    show({ doing: "Saving the file", done: 0, total: 0, cancel: null });
    expect(bar()?.hasAttribute("aria-valuenow")).toBe(false);
    expect(cross.disabled).toBe(true);
    expect(document.activeElement?.className).toBe("ks-stage");
  });

  it("does not flash, and leaves the keys on the slide", () => {
    const { show, cancel } = setup();
    show({ doing: "Drawing the slides", done: 1, total: 2, cancel });
    pass(200);
    screen.getByRole("button", { name: "Cancel the export" }).focus();
    pass(50);
    show(null);
    pass(200);
    expect(bar(), "it has not been there for long enough to be read").not.toBeNull();
    pass(400);
    expect(bar()).toBeNull();
    expect(document.activeElement?.className).toBe("ks-stage");
  });
});
