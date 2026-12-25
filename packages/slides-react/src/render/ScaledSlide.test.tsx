import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ScaledSlide } from "./ScaledSlide.tsx";

/** What tells a frame that its box has another width, as the browser would. */
const watchers: ((entries: { contentRect: { width: number } }[]) => void)[] = [];

const widthOf = (value: number) => Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value });

afterEach(() => {
  cleanup();
  watchers.length = 0;
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

const frame = (host: HTMLElement) => host.firstElementChild as HTMLElement;
const slide = (host: HTMLElement) => frame(host).firstElementChild as HTMLElement;

describe("a slide at the width of its box", () => {
  it.each([
    { name: "16:9", size: { w: 960, h: 540 }, scale: 0.25 },
    { name: "4:3", size: { w: 960, h: 720 }, scale: 0.25 },
    { name: "4:3, of another size", size: { w: 1280, h: 960 }, scale: 0.1875 },
    { name: "square", size: { w: 540, h: 540 }, scale: 240 / 540 },
  ])("is all of a $name slide, in a frame of the deck's own shape", ({ size, scale }) => {
    widthOf(240);
    const { container } = render(
      <ScaledSlide size={size} className="place">
        <p>The slide</p>
      </ScaledSlide>,
    );
    expect(frame(container).className).toBe("place");
    expect(frame(container).style.aspectRatio.replaceAll(" ", "")).toBe(`${size.w}/${size.h}`);
    // The slide is drawn at the deck's size and scaled to the box from its corner: nothing of it is outside.
    expect([slide(container).style.width, slide(container).style.height]).toEqual([`${size.w}px`, `${size.h}px`]);
    expect(slide(container).style.transform).toBe(`scale(${scale})`);
    expect(slide(container).style.transformOrigin).toBe("0 0");
    expect(slide(container).textContent).toBe("The slide");
  });

  it("follows its box when that changes width, to the fraction of a pixel", () => {
    widthOf(240);
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(run: (entries: { contentRect: { width: number } }[]) => void) {
          watchers.push(run);
        }
        observe() {}
        disconnect() {}
      },
    );
    const { container } = render(<ScaledSlide size={{ w: 960, h: 540 }} />);
    act(() => watchers.forEach((tell) => tell([{ contentRect: { width: 300.48 } }])));
    expect(slide(container).style.transform).toBe(`scale(${300.48 / 960})`);
  });

  it("is drawn at its own size while its box has no width yet", () => {
    const { container } = render(<ScaledSlide size={{ w: 960, h: 540 }} />);
    expect(slide(container).style.transform).toBe("scale(1)");
  });
});
