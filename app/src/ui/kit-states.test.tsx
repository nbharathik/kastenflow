// The kit pieces for controls and states: chip, search field, tabs, the round
// primary icon button, empty and error states, the view frame and skeletons.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IconButton } from "./Button";
import { Chip } from "./Chip";
import { SearchField } from "./SearchField";
import { EmptyState, ErrorLine, ErrorState } from "./States";
import { Tabs } from "./Tabs";
import { ViewFrame } from "./ViewFrame";
import { Skeleton, WAIT_MS } from "./Wait";

afterEach(cleanup);

describe("kit controls", () => {
  it("a chip toggles and removes", () => {
    const onClick = vi.fn();
    const onRemove = vi.fn();
    render(
      <Chip selected onClick={onClick} onRemove={onRemove}>
        Draft
      </Chip>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove Draft" }));
    expect(onRemove).toHaveBeenCalledOnce();
    cleanup();
    render(
      <Chip selected onClick={onClick}>
        Draft
      </Chip>,
    );
    const chip = screen.getByRole("button", { name: "Draft" });
    expect(chip.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(chip);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("a search field clears with its button and with Escape", () => {
    const onChange = vi.fn();
    render(<SearchField value="abc" onChange={onChange} placeholder="Find a card" size="sm" />);
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Find a card" }), { key: "Escape" });
    expect(onChange).toHaveBeenLastCalledWith("");
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it("tabs move with the arrows, Home and End", () => {
    const onChange = vi.fn();
    render(
      <Tabs
        label="History"
        value="a"
        onChange={onChange}
        tabs={[
          { value: "a", label: "Changes", count: 2 },
          { value: "b", label: "Sessions" },
          { value: "c", label: "More" },
        ]}
      />,
    );
    const first = screen.getByRole("tab", { name: /Changes/ });
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(screen.getByRole("tab", { name: "Sessions" }).getAttribute("tabindex")).toBe("-1");
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(onChange).toHaveBeenLastCalledWith("b");
    fireEvent.keyDown(first, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith("c");
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(onChange).toHaveBeenLastCalledWith("c");
  });

  it("an icon button can be round and primary", () => {
    render(<IconButton icon="send" label="Send" round primary />);
    const button = screen.getByRole("button", { name: "Send" });
    expect(button.className).toContain("is-round");
    expect(button.className).toContain("is-primary");
  });
});

describe("kit states", () => {
  it("an empty state shows its words and one action", () => {
    const run = vi.fn();
    render(<EmptyState icon="trash" title="The trash is empty." text="Nothing waits here." action={{ label: "Open Home", run }} />);
    expect(screen.getByText("The trash is empty.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Open Home" }));
    expect(run).toHaveBeenCalledOnce();
  });

  it("an error state is an alert with Try again", () => {
    const onRetry = vi.fn();
    render(<ErrorState message="The file is not JSON" onRetry={onRetry} />);
    expect(screen.getByRole("alert").textContent).toContain("The file is not JSON");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it("a view frame names its width", () => {
    const { container } = render(<ViewFrame width="full">Inside</ViewFrame>);
    expect(container.querySelector(".ui-frame.is-full")?.textContent).toBe("Inside");
  });

  it("a skeleton has the shape asked for and announces its words", () => {
    vi.useFakeTimers();
    const { container } = render(<Skeleton shape="deck" label="Opening the deck" />);
    act(() => {
      vi.advanceTimersByTime(WAIT_MS);
    });
    expect(container.querySelector(".ui-shape.is-deck")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Opening the deck…");
    vi.useRealTimers();
  });
});

describe("an error in a part of a view", () => {
  it("says what happened, what is safe, and has one button", () => {
    const onRetry = vi.fn();
    render(<ErrorLine message="The links could not be read: busy" safe="Your notes are unchanged." onRetry={onRetry} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain("The links could not be read: busy");
    expect(alert.textContent).toContain("Your notes are unchanged.");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
