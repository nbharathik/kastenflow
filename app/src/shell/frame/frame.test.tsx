// The top of the window is one row: the tabs, and at its right end, always at
// the same spot, the window's own actions. Where the system has no bar over it
// (Windows) the buttons to minimize, maximize and close stand there too.

import { act, cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "../../lib/api";
import { useEndRoom } from "./end-room";
import { ownFrame } from "./own-frame";
import { WindowButtons, type Frame } from "./WindowButtons";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-full");
});

describe("the window's own frame", () => {
  it("is drawn on Windows alone, in the app's window", () => {
    const agent = vi.spyOn(navigator, "userAgent", "get");
    const inWindow = vi.spyOn(api, "inWindow").mockReturnValue(true);
    agent.mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36");
    expect(ownFrame()).toBe(true);
    for (const other of ["Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)", "Mozilla/5.0 (X11; Linux x86_64)"]) {
      agent.mockReturnValue(other);
      expect(ownFrame(), other).toBe(false);
    }
    agent.mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
    inWindow.mockReturnValue(false);
    expect(ownFrame()).toBe(false);
  });
});

describe("the window's buttons", () => {
  const stands = { maximized: false, full: false };
  let frame: Frame;
  beforeEach(() => {
    Object.assign(stands, { maximized: false, full: false });
    frame = { minimize: vi.fn(async () => {}), toggleMaximize: vi.fn(async () => {}), close: vi.fn(async () => {}), isMaximized: async () => stands.maximized, isFullscreen: async () => stands.full };
  });
  const resized = () => act(async () => void window.dispatchEvent(new Event("resize")));
  const button = (name: string) => screen.getByRole("button", { name });

  it("minimize, maximize and close it, with names and without tooltips or Tab stops", async () => {
    await act(async () => void render(<WindowButtons frame={frame} />));
    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual(["Minimize", "Maximize", "Close"]);
    for (const one of screen.getAllByRole("button")) {
      expect(one.title).toBe("");
      expect(one.tabIndex).toBe(-1);
    }
    button("Minimize").click();
    button("Maximize").click();
    button("Close").click();
    for (const run of [frame.minimize, frame.toggleMaximize, frame.close]) expect(run).toHaveBeenCalledTimes(1);
  });

  it("offer the size before while the window is as large as the screen", async () => {
    await act(async () => void render(<WindowButtons frame={frame} />));
    stands.maximized = true;
    await resized();
    button("Restore").click();
    expect(frame.toggleMaximize).toHaveBeenCalledTimes(1);
    stands.maximized = false;
    await resized();
    expect(button("Maximize")).toBeTruthy();
  });

  it("are away in full screen, and there again after it", async () => {
    await act(async () => void render(<WindowButtons frame={frame} />));
    const root = document.documentElement;
    expect(root.hasAttribute("data-full")).toBe(false);
    stands.full = true;
    await resized();
    expect(root.hasAttribute("data-full")).toBe(true);
    stands.full = false;
    await resized();
    expect(root.hasAttribute("data-full")).toBe(false);
  });

  it("stay where the window does not answer", async () => {
    frame.isMaximized = () => Promise.reject(new Error("gone"));
    frame.close = vi.fn(() => Promise.reject(new Error("gone")));
    await act(async () => void render(<WindowButtons frame={frame} />));
    button("Close").click();
    expect(button("Maximize")).toBeTruthy();
  });
});

describe("the row at the top", () => {
  /** jsdom lays nothing out: the row ends at `right`, and what stands at the window's end begins at 900. */
  function Row({ right, last }: { right: number; last: boolean }) {
    const row = useRef<HTMLDivElement>(null);
    useEndRoom(row, last);
    return (
      <div data-window-room="">
        <div ref={(el) => void ((row.current = el), el && (el.getBoundingClientRect = () => ({ right }) as DOMRect))} data-testid="row" />
        <div data-window-end="" ref={(el) => void (el && (el.getBoundingClientRect = () => ({ left: 900 }) as DOMRect))} />
      </div>
    );
  }
  const room = () => screen.getByTestId("row").style.getPropertyValue("--end-room");

  it("leaves the window's own actions their room in the last pane alone", () => {
    render(<Row right={1000} last />);
    expect(room()).toBe("100px");
    cleanup();
    // What stands beside the panes has the end of the row over it.
    render(<Row right={640} last />);
    expect(room()).toBe("0px");
    cleanup();
    render(<Row right={1000} last={false} />);
    expect(room()).toBe("");
  });

  it("goes on over everything that stands at the side", () => {
    const css = (...path: string[]) => readFileSync(join(import.meta.dirname, "..", "..", ...path), "utf8");
    for (const [path, selector] of [
      [["shell", "peek", "peek.css"], ".kasten-peek-side {"],
      [["features", "stack", "stack.css"], ".kasten-stack {"],
      [["features", "chat", "panels", "ai-panels.css"], ".kasten-ai-panels {"],
      [["features", "chat", "dock.css"], '.kasten-chat-dock[data-chat="side"] {'],
    ] as const) {
      const text = css(...path);
      const from = text.indexOf(`\n${selector}`);
      expect(from, selector).toBeGreaterThan(-1);
      expect(text.slice(from, text.indexOf("}", from)), selector).toContain("margin-top: var(--bar-tabs);");
    }
  });
});
