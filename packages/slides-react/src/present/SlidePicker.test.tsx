import type { Deck, Slide } from "@kasten-slides/wasm";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { planOf } from "./plan.ts";
import { Gallery, Overview } from "./SlidePicker.tsx";

const slide = (id: string): Slide => ({ id, layout: "blank", elements: [] });
const deckOf = (size: Deck["size"], slides: Slide[]): Deck => ({ ...plainDeck([]).deck, size, slides });

beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 120 });
});

afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
});

/** The scale each slide of the list is drawn at. */
const scales = (host: HTMLElement) => [...host.querySelectorAll<HTMLElement>(".ks-slide")].map((node) => node.parentElement?.style.transform);

describe("the slides to pick from", () => {
  it.each([
    { name: "16:9", size: { w: 960, h: 540 } },
    { name: "4:3", size: { w: 960, h: 720 } },
  ])("are whole in the gallery and in the overview, for a $name deck", ({ size }) => {
    const deck = deckOf(size, [slide("a"), slide("b")]);
    const props = { deck, plan: planOf(deck), imageUrl: () => undefined, current: "a", onGo: vi.fn() };
    const gallery = render(<Gallery {...props} />);
    expect(scales(gallery.container)).toEqual(["scale(0.125)", "scale(0.125)"]);
    const overview = render(<Overview {...props} onClose={vi.fn()} />);
    expect(scales(overview.container)).toEqual(["scale(0.125)", "scale(0.125)"]);
  });

  it("are all there when one of them cannot be drawn", () => {
    const said = vi.spyOn(console, "error").mockImplementation(() => {});
    const deck = deckOf({ w: 960, h: 540 }, [slide("a"), { id: "b", layout: "blank" } as unknown as Slide, slide("c")]);
    const { container, getByText } = render(<Overview deck={deck} plan={planOf(deck)} imageUrl={() => undefined} current="a" onGo={vi.fn()} onClose={vi.fn()} />);
    expect(container.querySelectorAll(".ks-pv-pick")).toHaveLength(3);
    expect(container.querySelectorAll(".ks-slide")).toHaveLength(2);
    expect(getByText("This slide could not be drawn.")).toBeTruthy();
    said.mockRestore();
  });
});
