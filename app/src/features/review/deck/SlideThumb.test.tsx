import type { Deck, Slide } from "@kasten-slides/wasm";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The package is the real one, but for the slide itself, which needs a theme and an engine to draw.
vi.mock("@kasten-slides/react", async (original) => ({
  ...(await original<typeof import("@kasten-slides/react")>()),
  SlideView: ({ slide }: { slide: Slide }) => <p data-testid="slide">{slide.id}</p>,
}));

import { SlideThumb } from "./SlideThumb";

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 240 });
});

afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

describe("a slide in Review", () => {
  it.each([
    { name: "16:9", size: { w: 960, h: 540 } },
    { name: "4:3", size: { w: 960, h: 720 } },
  ])("is shown whole, in the shape of a $name deck", ({ size }) => {
    const slide = { id: "a", layout: "blank", elements: [] } as Slide;
    render(<SlideThumb deck={{ size, slides: [slide] } as unknown as Deck} slide={slide} number={1} label="Before: slide 1" />);
    const picture = screen.getByRole("img", { name: "Before: slide 1" });
    const frame = picture.firstElementChild as HTMLElement;
    expect(frame.style.aspectRatio.replaceAll(" ", "")).toBe(`${size.w}/${size.h}`);
    expect((frame.firstElementChild as HTMLElement).style.transform).toBe("scale(0.25)");
    expect(screen.getByTestId("slide").textContent).toBe("a");
  });
});
