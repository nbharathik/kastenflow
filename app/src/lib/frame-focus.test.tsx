// The focus inside a frame: the box round the frame hears of it, and of its going, also from one frame to the next.

import { act, cleanup, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useFrameFocus } from "./frame-focus";

function Box({ name }: { name: string }) {
  const box = useRef<HTMLDivElement>(null);
  const inside = useFrameFocus(box);
  return (
    <div ref={box} data-name={name} data-inside={inside || undefined}>
      <iframe title={name} />
    </div>
  );
}

const frame = (name: string) => document.querySelector<HTMLIFrameElement>(`iframe[title="${name}"]`)!;
const shown = () => [...document.querySelectorAll<HTMLElement>("[data-inside]")].map((el) => el.dataset.name);
/** A browser takes the focus from the window as it gives it to a frame. */
const into = (name: string) =>
  act(() => {
    frame(name).focus();
    window.dispatchEvent(new Event("blur"));
  });

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the focus in a frame", () => {
  it("is told to the box it stands in, and to no other", () => {
    render(
      <>
        <Box name="one" />
        <Box name="two" />
        <button>Elsewhere</button>
      </>,
    );
    expect(shown()).toEqual([]);
    into("one");
    expect(shown()).toEqual(["one"]);
    act(() => screen.getByText("Elsewhere").focus());
    expect(shown()).toEqual([]);
  });

  it("is followed from one frame to the next, of which the window hears nothing", () => {
    render(
      <>
        <Box name="one" />
        <Box name="two" />
      </>,
    );
    into("one");
    act(() => {
      frame("two").focus();
      vi.advanceTimersByTime(400);
    });
    expect(shown()).toEqual(["two"]);
  });

  it("looks no more once nobody asks, and while no frame has it", () => {
    const { unmount } = render(<Box name="one" />);
    expect(vi.getTimerCount()).toBe(0);
    into("one");
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
