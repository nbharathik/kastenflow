// A deck inside a page: the current slide, arrows and a count, Present and
// Open. The slide engine's drawing is stood in for; what is checked is which
// slide is shown and what the buttons do.

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { VaultClient } from "../../lib/vault/types";
import { useWorkspace } from "../workspace/store";
import { DeckEmbedView } from "./DeckEmbedView";
import { presentFrom } from "./embed-present";
import { useDecks } from "./store";

const present = vi.hoisted(() => ({ close: vi.fn(), openPresentation: vi.fn(), willPresent: vi.fn(), fillScreen: vi.fn() as unknown, screens: undefined as unknown }));

// The package is the real one, but for the slide (the engine draws it) and the presentation (nothing opens over a test).
vi.mock("@kasten-slides/react", async (original) => ({
  ...(await original<typeof import("@kasten-slides/react")>()),
  SlideView: ({ slide, number, count }: { slide: { id: string }; number: number; count: number }) => (
    <div data-testid="slide">
      {slide.id} {number}/{count}
    </div>
  ),
  openPresentation: present.openPresentation,
}));
vi.mock("./kasten-host", () => ({
  kastenHost: () => ({ imageUrl: (path: string) => `asset://${path}`, willPresent: present.willPresent, fillScreen: present.fillScreen, screens: present.screens }),
}));

const text = (slides: number) => JSON.stringify({ size: { w: 1280, h: 720 }, slides: Array.from({ length: slides }, (_, i) => ({ id: `s${i + 1}` })) });

function vault(slides: number) {
  const deck = vi.fn(async (path: string) => ({ path, text: text(slides), hash: "h", modified: 1 }));
  return { client: { deck } as unknown as VaultClient, deck };
}

const info = (slides: number, modified: number) => ({ path: "talks/pitch.deck", title: "Pitch", project: null, slides, modified, size: 1, problem: null });
const shown = () => screen.getByTestId("slide").textContent;
const button = (name: string | RegExp) => screen.getByRole("button", { name }) as HTMLButtonElement;

beforeEach(() => {
  // The slide is scaled to the width of its box.
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, value: 640 });
  useDecks.setState({ list: [] });
  present.openPresentation.mockReturnValue({ close: present.close, update: vi.fn() });
});

afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as { clientWidth?: number }).clientWidth;
  vi.clearAllMocks();
});

describe("a deck in a page", () => {
  it("shows the first slide and looks through the deck with the arrows and the keys", async () => {
    const { client, deck } = vault(3);
    useWorkspace.setState({ client });
    render(<DeckEmbedView path="talks/pitch.deck" />);
    await screen.findByTestId("slide");
    expect(shown()).toBe("s1 1/3");
    expect(deck).toHaveBeenCalledWith("talks/pitch.deck");
    expect(screen.getByText("1 / 3")).toBeTruthy();
    expect(button("Previous slide").disabled).toBe(true);
    fireEvent.click(button("Next slide"));
    expect(shown()).toBe("s2 2/3");
    const view = screen.getByTestId("slide").closest(".kasten-deck-view")!;
    fireEvent.keyDown(view, { key: "ArrowRight" });
    expect(screen.getByText("3 / 3")).toBeTruthy();
    expect(button("Next slide").disabled).toBe(true);
    fireEvent.keyDown(view, { key: "ArrowLeft" });
    expect(shown()).toBe("s2 2/3");
  });

  it("reads the deck again when its file changes, and keeps within the slides that are left", async () => {
    const { client, deck } = vault(3);
    useWorkspace.setState({ client });
    useDecks.setState({ list: [info(3, 1)] });
    render(<DeckEmbedView path="talks/pitch.deck" />);
    await screen.findByTestId("slide");
    fireEvent.click(button("Next slide"));
    fireEvent.click(button("Next slide"));
    expect(shown()).toBe("s3 3/3");
    deck.mockImplementation(async (path: string) => ({ path, text: text(2), hash: "h2", modified: 2 }));
    act(() => useDecks.setState({ list: [info(2, 2)] }));
    await waitFor(() => expect(screen.getByText("2 / 2")).toBeTruthy());
    expect(deck).toHaveBeenCalledTimes(2);
  });

  it("begins at the slide the page names, and keeps another in its place", async () => {
    const { client } = vault(3);
    useWorkspace.setState({ client });
    const choose = vi.fn(() => true);
    render(<DeckEmbedView path="talks/pitch.deck" slide={{ id: "s2", choose }} />);
    await screen.findByTestId("slide");
    expect(shown()).toBe("s2 2/3");
    fireEvent.click(button("Next slide"));
    fireEvent.click(button("Always show this slide here"));
    expect(choose).toHaveBeenCalledWith("s3");
    fireEvent.click(button("Begin at the first slide again"));
    expect(choose).toHaveBeenLastCalledWith(null);
    // The slide on the screen is still the one that was looked at.
    expect(shown()).toBe("s3 3/3");
  });

  it("opens the deck, and presents it from the slide on show", async () => {
    const { client } = vault(3);
    const openPath = vi.fn();
    useWorkspace.setState({ client, openPath });
    render(<DeckEmbedView path="talks/pitch.deck" />);
    await screen.findByTestId("slide");
    fireEvent.click(button("Next slide"));
    // Both are icons with a name and a tooltip, not words.
    expect([button("Open the deck").textContent, button("Present from this slide").textContent]).toEqual(["", ""]);
    expect([button("Open the deck").title, button("Present from this slide").title]).toEqual(["Open the deck", "Present from this slide"]);
    fireEvent.click(button(/Open/));
    expect(openPath).toHaveBeenCalledWith("talks/pitch.deck");
    fireEvent.click(button(/Present/));
    await waitFor(() => expect(present.openPresentation).toHaveBeenCalledTimes(1));
    expect(present.openPresentation).toHaveBeenCalledWith(expect.objectContaining({ start: 1, deck: expect.objectContaining({ slides: expect.any(Array) }) }));
  });

  it("says when the deck is empty or cannot be read", async () => {
    const { client, deck } = vault(0);
    useWorkspace.setState({ client });
    const { unmount } = render(<DeckEmbedView path="talks/empty.deck" />);
    expect(await screen.findByText("An empty deck.")).toBeTruthy();
    unmount();
    deck.mockRejectedValue(new Error("Gone"));
    render(<DeckEmbedView path="talks/gone.deck" />);
    expect(await screen.findByText("Gone")).toBeTruthy();
  });
});

describe("presenting from a page", () => {
  it("leaves the deck in the page on the last slide shown", async () => {
    const { client } = vault(4);
    useWorkspace.setState({ client });
    present.willPresent.mockReset();
    present.fillScreen = undefined;
    render(<DeckEmbedView path="talks/pitch.deck" />);
    await screen.findByTestId("slide");
    fireEvent.click(button("Next slide"));
    fireEvent.click(button("Present from this slide"));
    await waitFor(() => expect(present.openPresentation).toHaveBeenCalledTimes(1));
    const request = present.openPresentation.mock.calls[0]![0] as { start: number; onClosed(slide: string | null): void };
    expect(request.start).toBe(1);
    act(() => request.onClosed("s4"));
    expect(shown()).toBe("s4 4/4");
    act(() => request.onClosed("s1"));
    expect(shown()).toBe("s1 1/4");
    act(() => request.onClosed("gone"));
    expect(shown()).toBe("s1 1/4");
  });

  it("lets the desktop app permit what the deck embeds, fills its screen, and tidies up when it closes", async () => {
    const { client } = vault(2);
    const finished = vi.fn();
    const leave = vi.fn();
    const fillScreen = vi.fn().mockResolvedValue(leave);
    present.willPresent.mockResolvedValue(finished);
    present.fillScreen = fillScreen;
    const deck = JSON.parse(text(2));
    await presentFrom(client, "talks/pitch.deck", deck, 1, vi.fn());
    expect(present.willPresent).toHaveBeenCalledWith(deck);
    const request = present.openPresentation.mock.calls[0]![0] as { start: number; imageUrl(path: string): string; fullscreen(): void; onClosed(slide: string | null): void };
    expect(request.start).toBe(1);
    expect(request.imageUrl("a.png")).toBe("asset://a.png");
    // The screen is filled from the start; F gives it back, and again takes it.
    expect(fillScreen).toHaveBeenCalledTimes(1);
    request.fullscreen();
    expect(leave).toHaveBeenCalledTimes(1);
    request.fullscreen();
    await waitFor(() => expect(fillScreen).toHaveBeenCalledTimes(2));
    await act(async () => {});
    request.onClosed(null);
    expect(finished).toHaveBeenCalledTimes(1);
    // Closing gives back what F took last.
    expect(leave).toHaveBeenCalledTimes(2);
  });

  it("ends the presentation when the person leaves full screen another way, and gives everything back when it fails to open", async () => {
    const { client } = vault(2);
    const finished = vi.fn();
    let left: () => void = () => {};
    present.willPresent.mockResolvedValue(finished);
    present.fillScreen = vi.fn(async (onLeft: () => void) => ((left = onLeft), () => {}));
    await presentFrom(client, "talks/pitch.deck", JSON.parse(text(2)), 0, vi.fn());
    left();
    expect(present.close).toHaveBeenCalledTimes(1);
    const leave = vi.fn();
    present.fillScreen = vi.fn().mockResolvedValue(leave);
    present.openPresentation.mockImplementationOnce(() => {
      throw new Error("no room");
    });
    finished.mockClear();
    await expect(presentFrom(client, "talks/pitch.deck", JSON.parse(text(2)), 0, vi.fn())).rejects.toThrow("no room");
    expect(finished).toHaveBeenCalledTimes(1);
    expect(leave).toHaveBeenCalledTimes(1);
  });

  it("opens a plain presentation where the app has no screen of its own", async () => {
    const { client } = vault(1);
    present.willPresent.mockReset();
    present.fillScreen = undefined;
    await presentFrom(client, "talks/pitch.deck", JSON.parse(text(1)), 0, vi.fn());
    expect(present.openPresentation.mock.calls[0]![0]).not.toHaveProperty("fullscreen");
  });

  it("carries the slideshow options and the screens, as the editor's show does", async () => {
    const { client } = vault(1);
    present.willPresent.mockReset();
    present.fillScreen = undefined;
    present.screens = { list: vi.fn().mockResolvedValue([]), swap: vi.fn(), moveTo: vi.fn() };
    try {
      await presentFrom(client, "talks/pitch.deck", JSON.parse(text(1)), 0, vi.fn());
    } finally {
      present.screens = undefined;
    }
    const request = present.openPresentation.mock.calls[0]![0] as { matte: unknown; toolbar: unknown; screens?: { list(): unknown } };
    expect(request.matte).toBe("black");
    expect(request.toolbar).toBe(true);
    expect(typeof request.screens?.list).toBe("function");
    // Where the host has no screens the show offers no menu of them.
    await presentFrom(client, "talks/pitch.deck", JSON.parse(text(1)), 0, vi.fn());
    expect(present.openPresentation.mock.calls[1]![0]).not.toHaveProperty("screens");
  });
});
