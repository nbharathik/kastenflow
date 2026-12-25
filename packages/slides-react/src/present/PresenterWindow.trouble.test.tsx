import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { plainDeck } from "../render/testing/decks.ts";
import { loadEngine } from "../test/engine.ts";
import { PresenterWindow, loadView } from "./PresenterWindow.tsx";
import type { PresentMessage } from "./sync.ts";
import { echoBus } from "./wire.ts";

// What the presenter's window does when something in it fails. The show is another window and goes on whatever happens here.

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string, extra: Partial<Slide> = {}): Slide => ({ id, layout: "blank", elements: [], ...extra });
const deckOf = (...slides: Slide[]): Deck => ({ ...plainDeck([]).deck, title: "The talk", slides });
/** A slide nothing can be drawn from. */
const broken = (id: string): Slide => ({ id, layout: "blank" }) as unknown as Slide;

let host: HTMLDivElement;
let root: Root;
let said: ReturnType<typeof vi.spyOn>;

beforeAll(loadEngine);
beforeAll(loadView);

beforeEach(() => {
  said = vi.spyOn(console, "error").mockImplementation(() => {});
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  localStorage.clear();
});

afterEach(async () => {
  vi.useRealTimers();
  await act(async () => root.unmount());
  host.remove();
  said.mockRestore();
});

const render = (ui: React.ReactElement) => act(async () => root.render(ui));
const flush = () =>
  act(async () => {
    for (let i = 0; i < 8; i++) await Promise.resolve();
  });
const advance = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
const press = (key: string) => act(async () => void window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })));
const text = () => host.textContent?.replaceAll(/\s+/g, " ").trim() ?? "";
const button = (name: string) => [...host.querySelectorAll("button")].find((one) => one.textContent === name);

/** The show at the other end of the link: what it says (`answer` gives nothing once it is over), and what it heard. */
function showOf(bus: ReturnType<typeof echoBus>, answer: () => PresentMessage | null) {
  const link = bus.end("show");
  const heard: PresentMessage[] = [];
  link.subscribe((message) => {
    heard.push(message);
    const said = message.type === "hello" ? answer() : null;
    if (said) link.post(said);
  });
  return { link, asked: () => heard.filter((m) => m.type === "hello").length, moves: () => heard.filter((m) => m.type === "state") };
}

const given = (deck: Deck, images: Record<string, string> = {}, since = 1): PresentMessage => ({ type: "deck", deck, images, state: { indexh: 0, indexv: 0 }, since });

describe("a slide that cannot be drawn", () => {
  it("is a page that says so, and the talk is driven past it from this window", async () => {
    const bus = echoBus();
    const show = showOf(bus, () => given(deckOf(broken("a"), slide("b", { notes: "Say hello" }), slide("c"))));
    await render(<PresenterWindow sync={bus.end("presenter")} />);
    await flush();
    expect(text()).toContain("This slide could not be drawn.");
    expect(text()).toContain("Slide 1 / 3");
    await press("ArrowRight");
    await flush();
    expect(show.moves().at(-1)).toEqual({ type: "state", state: expect.objectContaining({ indexh: 1 }) });
    expect(text()).toContain("Say hello");
    // The list of slides at the side still says so of the first one.
    expect(host.querySelector(".ks-pv-now")?.textContent).not.toContain("This slide could not be drawn.");
  });
});

describe("a view that cannot be drawn", () => {
  it("leaves the ways on, with the same keys, and is drawn again when the talk moves on", async () => {
    const bus = echoBus();
    // Notes that are no text: the view itself throws on them, and not one slide in it.
    const show = showOf(bus, () => given(deckOf(slide("a", { notes: 5 as unknown as string }), slide("b", { notes: "Say hello" }))));
    await render(<PresenterWindow sync={bus.end("presenter")} onClose={() => {}} />);
    await flush();
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("The presenter view ran into a problem. The show goes on.");
    expect(["Next", "Try again", "End the show", "Close"].map((name) => button(name) !== undefined)).toEqual([true, true, true, true]);
    await press("ArrowRight");
    await flush();
    expect(show.moves()).toHaveLength(1);
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(text()).toContain("Say hello");
  });
});

describe("a deck too large for what joins the windows", () => {
  it("is said in words, and not asked for again and again", async () => {
    vi.useFakeTimers();
    const bus = echoBus();
    let over = false;
    const show = showOf(bus, () => (over ? null : { type: "toolarge" }));
    await render(<PresenterWindow sync={bus.end("presenter")} />);
    await flush();
    expect(text()).toContain("This deck is too large for the presenter view.");
    expect(text()).toContain("The show itself goes on.");
    const asked = show.asked();
    // The show is there: it says so every two seconds, and the window does not take that for a reason to ask.
    for (let i = 0; i < 5; i++) {
      show.link.post({ type: "beat" });
      await advance(2000);
    }
    expect(show.asked()).toBe(asked);
    // The show ends; the next one may be of another deck.
    over = true;
    show.link.post({ type: "bye" });
    await flush();
    expect(text()).toContain("Waiting for the show…");
    expect(show.asked()).toBeGreaterThan(asked);
  });
});

describe("a picture that was large when the show ended", () => {
  it("is not large in the next show", async () => {
    const picture = slide("a", { elements: [{ id: "p", type: "image", x: 0, y: 0, w: 100, h: 100, src: "assets/a.png", alt: "A map" }] as unknown as Slide["elements"] });
    const bus = echoBus();
    let since = 1;
    const { link } = showOf(bus, () => given(deckOf(picture), { "assets/a.png": "data:image/gif;base64,R0lGODlhAQABAAAAACw=" }, since));
    await render(<PresenterWindow sync={bus.end("presenter")} />);
    await flush();
    link.post({ type: "zoom", element: "p" });
    await flush();
    await vi.waitFor(async () => {
      await flush();
      expect(host.querySelector(".ks-pv-zoomed")).not.toBeNull();
    });
    since = 2;
    link.post({ type: "bye" });
    await flush();
    await flush();
    expect(text()).toContain("Slide 1 / 1");
    expect(host.querySelector(".ks-pv-zoomed")).toBeNull();
  });
});
