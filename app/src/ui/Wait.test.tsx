// A wait shows nothing at first, then a skeleton (a whole view) or a spinner
// with its words (a part); screen readers hear the words at once.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { LEAST_MS } from "./useDelayed";
import { Loading, LONG_MS, Wait, WAIT_MS } from "./Wait";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("Wait", () => {
  it("draws nothing at first, but announces the words", () => {
    const { container } = render(<Wait label="Opening the board" view />);
    expect(screen.getByRole("status").textContent).toBe("Opening the board…");
    expect(container.querySelector(".ui-bones")).toBeNull();
    act(() => {
      vi.advanceTimersByTime(WAIT_MS - 1);
    });
    expect(container.querySelector(".ui-bones")).toBeNull();
  });

  it("then shows a skeleton for a whole view", () => {
    const { container } = render(<Wait label="Opening the board" view />);
    act(() => {
      vi.advanceTimersByTime(WAIT_MS);
    });
    expect(container.querySelector(".ui-bones")).not.toBeNull();
    expect(container.querySelector(".ui-spinner")).toBeNull();
  });

  it("then shows a spinner and the words for a part of a view", () => {
    const { container } = render(<Wait label="Reading the history" />);
    act(() => {
      vi.advanceTimersByTime(WAIT_MS);
    });
    expect(container.querySelector(".ui-spinner")).not.toBeNull();
    expect(container.querySelector(".ui-bones")).toBeNull();
    expect(container.querySelector(".ui-wait-note")?.textContent).toBe("Reading the history…");
  });

  it("offers Cancel once it takes long, where it can be left", () => {
    const onCancel = vi.fn();
    render(<Wait label="Looking" onCancel={onCancel} />);
    act(() => void vi.advanceTimersByTime(LONG_MS - 1));
    expect(screen.queryByRole("button")).toBeNull();
    act(() => void vi.advanceTimersByTime(1));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledOnce();
  });

  it("offers no Cancel where there is nothing to go back to", () => {
    render(<Wait label="Looking" />);
    act(() => void vi.advanceTimersByTime(LONG_MS * 2));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("can be told not to wait", () => {
    const { container } = render(<Wait label="x" delay={0} />);
    expect(container.querySelector(".ui-spinner")).not.toBeNull();
  });
});

describe("Loading", () => {
  const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));
  const at = (when: boolean) => (
    <Loading when={when} label="Opening the list" shape="list">
      Here
    </Loading>
  );

  it("never shows a placeholder for a quick read", () => {
    const { container, rerender } = render(at(true));
    wait(WAIT_MS - 1);
    rerender(at(false));
    expect(container.textContent).toBe("Here");
    wait(1000);
    expect(container.querySelector(".ui-shape")).toBeNull();
  });

  it("keeps a placeholder that has come for a moment", () => {
    const { container, rerender } = render(at(true));
    wait(WAIT_MS);
    expect(container.querySelector(".ui-shape")).not.toBeNull();
    wait(10);
    rerender(at(false));
    wait(LEAST_MS - 20);
    expect(container.querySelector(".ui-shape")).not.toBeNull();
    wait(20);
    expect(container.textContent).toBe("Here");
  });
});
