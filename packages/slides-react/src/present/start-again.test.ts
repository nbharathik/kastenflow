// A talk that is cut off (the page goes away under it) goes on where it was; one that is ended does not.

import type { Deck, Slide } from "@kasten-slides/wasm";
import { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { SlidesHost } from "../editor/host.ts";
import type { EditorSession } from "../editor/session/session.ts";
import { plainDeck } from "../render/testing/decks.ts";
import { keepPlace } from "./left-off.ts";
import { presenting } from "./open.tsx";
import { presentDeck } from "./start.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const slide = (id: string, steps = 0): Slide => ({ id, layout: "blank", elements: [], ...(steps ? { steps } : {}) });
const deck: Deck = { ...plainDeck([]).deck, slides: [slide("a"), slide("b", 3), slide("c")] };
const KEY = "kasten-slides-show-place";
const kept = () => JSON.parse(localStorage.getItem(KEY) ?? "null") as { slide: string; step: number; since: number } | null;
const tick = (ms: number) => act(async () => void (await new Promise((done) => setTimeout(done, ms))));

async function start(from: "start" | "current", options = {}): Promise<{ notify: ReturnType<typeof vi.fn>; goTo: ReturnType<typeof vi.fn> }> {
  const notify = vi.fn();
  const goTo = vi.fn();
  const session = { deck, state: { slideId: "c" }, exports: {}, goTo } as unknown as EditorSession;
  const host = { save: async () => ({ status: "saved" }), imageUrl: () => undefined, addImage: async () => "", deliver: async () => {}, notify } as unknown as SlidesHost;
  await act(async () => void (await presentDeck(session, host, from, options)));
  for (let tries = 0; !document.querySelector(".reveal.ready") && tries < 200; tries++) await tick(25);
  await tick(50);
  return { notify, goTo };
}

async function leave(): Promise<void> {
  for (let tries = 0; presenting() && tries < 200; tries++) {
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true })));
    await tick(25);
  }
  await tick(10);
}

beforeEach(() => {
  localStorage.clear();
  document.body.innerHTML = '<div id="editor"></div>';
});
afterEach(async () => {
  await leave();
  document.body.innerHTML = "";
});

describe("a talk that was cut off", () => {
  it("keeps its place while it runs, and nothing once it is ended", async () => {
    await start("current");
    expect(kept()).toMatchObject({ slide: "c", step: 0 });
    await leave();
    expect(kept()).toBeNull();
  });

  it("is not cut off when the audience has seen its end", async () => {
    await start("current");
    await act(async () => void document.dispatchEvent(new KeyboardEvent("keydown", { key: "PageDown", bubbles: true, cancelable: true })));
    await tick(25);
    expect(document.querySelector(".ks-show")?.textContent).toMatch(/end of/i);
    expect(kept()).toBeNull();
  });

  it("goes on at the slide and the step it was at, with the clock it had", async () => {
    const since = Date.now() - 60_000;
    keepPlace(deck.id, { slide: "b", step: 2, since });
    const { notify, goTo } = await start("start");
    expect(kept()).toMatchObject({ slide: "b", step: 2, since });
    await leave();
    expect(goTo).toHaveBeenCalledWith("b");
    // It is for the person presenting while they present, not for afterwards.
    expect(notify).not.toHaveBeenCalled();
  });

  it("begins at the slide that was chosen", async () => {
    keepPlace(deck.id, { slide: "b", step: 2, since: Date.now() - 60_000 });
    await start("current");
    expect(kept()).toMatchObject({ slide: "c", step: 0 });
  });
});
