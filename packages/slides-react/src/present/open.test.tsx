import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { claimShow, openPresentation, presenting } from "./open.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The show itself, as far as what opens it can tell: it says which slide is on the screen, and throws where it is told to.
const show = vi.hoisted(() => ({ throwsAt: null as string | null, props: null as { start: number; onExit(): void; onSlide?(id: string): void } | null }));
vi.mock("./PresentMode.tsx", async () => {
  const { useEffect } = await import("react");
  return {
    PresentMode: (props: { deck: Deck; start: number; onExit(): void; onSlide?(id: string): void }) => {
      const id = props.deck.slides[props.start]?.id ?? "";
      if (id === show.throwsAt) throw new Error("the chart has no series");
      show.props = props;
      useEffect(() => props.onSlide?.(id), [props, id]);
      return <p data-shown={id}>The show</p>;
    },
  };
});

const slide = (id: string): Slide => ({ id, layout: "blank", elements: [] });
const deck: Deck = { ...plainDeck([]).deck, slides: [slide("a"), slide("b"), slide("c")] };
const shown = () => document.querySelector("[data-shown]")?.getAttribute("data-shown");
const button = (name: string) => [...document.querySelectorAll("button")].find((one) => one.textContent === name);
const press = (key: string) => act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const open = (start: number, onClosed = vi.fn()) => act(async () => openPresentation({ deck, start, imageUrl: () => undefined, onClosed }));

let said: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  said = vi.spyOn(console, "error").mockImplementation(() => {});
  document.body.innerHTML = '<div id="page"></div>';
  show.throwsAt = null;
});

afterEach(async () => {
  if (presenting()) await act(async () => show.props?.onExit());
  if (presenting()) await press("Escape");
  await act(async () => {});
  said.mockRestore();
});

describe("a show that throws", () => {
  it("says so in the window, can be shown again where it was, and goes on to the next slide", async () => {
    const opened = await open(0);
    expect(shown()).toBe("a");
    // The talk moves on, and the slide after next cannot be drawn.
    await act(async () => show.props?.onSlide?.("b"));
    show.throwsAt = "b";
    await act(async () => opened.update({ start: 1 }));
    expect(shown()).toBeUndefined();
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("The show ran into a problem.");
    expect(document.querySelector('[role="alert"]')?.textContent).toContain("the chart has no series");
    expect(document.activeElement).toBe(button("Show it again"));
    // Still broken: it stays a page with the ways on, never an empty window.
    await act(async () => button("Show it again")?.click());
    expect(button("Next slide")).toBeTruthy();
    await act(async () => button("Next slide")?.click());
    expect(shown()).toBe("c");
  });

  it("goes on with the key for the next slide", async () => {
    show.throwsAt = "a";
    await open(0);
    await press("PageDown");
    expect(shown()).toBe("b");
  });

  it("lets the person leave with Esc, and the page behind it can be used again", async () => {
    show.throwsAt = "a";
    const closed = vi.fn();
    await open(0, closed);
    expect(document.getElementById("page")?.inert).toBe(true);
    await press("Escape");
    expect(presenting()).toBe(false);
    expect(document.getElementById("page")?.inert).toBe(false);
    expect(document.querySelector(".ks-show-root")).toBeNull();
    expect(closed).toHaveBeenCalledTimes(1);
  });
});

describe("one show at a time", () => {
  it("is claimed before what shows it gets ready, so a second press in that moment does nothing", async () => {
    const release = claimShow();
    expect(release).not.toBeNull();
    expect(presenting()).toBe(true);
    expect(claimShow()).toBeNull();
    release?.();
    expect(presenting()).toBe(false);
    await open(0);
    expect(claimShow()).toBeNull();
  });
});
