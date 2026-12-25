// The thumbnail of the slide being written on is drawn now and then, not for every key; the others are not drawn at all.

import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { plainText } from "../factory.ts";
import { Filmstrip } from "./Filmstrip.tsx";
import { LONGEST, PAUSE } from "./calm.tsx";
import { openDeck } from "./test-support.ts";

afterEach(cleanup);

const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

describe("typing on a slide", () => {
  it("draws its thumbnail at the first key and once more when the keys pause, and leaves the others alone", async () => {
    const { session, ui } = await openDeck({ slides: 5 });
    const second = session.deck.slides[1]!;
    const title = second.elements.find((e) => e.placeholder === "title")!;
    const { container } = render(<Filmstrip session={session} ui={ui} />);
    const thumbs = () => [...container.querySelectorAll<HTMLElement>(".ks-thumb")];
    const drawn = new Map<number, number>();
    const watch = new MutationObserver((records) => {
      const touched = new Set(records.map((r) => thumbs().findIndex((thumb) => thumb.contains(r.target))));
      for (const i of touched) drawn.set(i, (drawn.get(i) ?? 0) + 1);
    });
    watch.observe(container.querySelector(".ks-fs-list")!, { subtree: true, childList: true, characterData: true });
    const type = (words: string) => act(() => void session.elements.setText(title.id, plainText(words), second.id, true));
    const started = performance.now();
    for (let i = 1; i <= 12; i++) {
      type("Why tools?".slice(0, i));
      await Promise.resolve();
    }
    const quick = performance.now() - started < PAUSE;
    await wait(PAUSE + 100);
    expect(thumbs()[1]!.textContent).toContain("Why tools?");
    // On a very slow machine the twelve keys are no burst; the words above are still held to.
    if (quick) expect([...drawn]).toEqual([[1, 2]]);
    expect(LONGEST).toBeGreaterThan(PAUSE);
    watch.disconnect();
  });

  it("shows an undo at once", async () => {
    const { session, ui } = await openDeck({ slides: 3 });
    const second = session.deck.slides[1]!;
    const title = second.elements.find((e) => e.placeholder === "title")!;
    const { container } = render(<Filmstrip session={session} ui={ui} />);
    const words = () => container.querySelectorAll(".ks-thumb")[1]!.textContent;
    act(() => void session.elements.setText(title.id, plainText("Changed"), second.id));
    expect(words()).toContain("Changed");
    await wait(PAUSE + 50);
    act(() => session.undo());
    expect(words()).toContain("Slide 2");
  });
});
