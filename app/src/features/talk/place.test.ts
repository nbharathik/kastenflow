import { afterEach, expect, it, vi } from "vitest";

import type { PageEditorHandle } from "../pages/editor/PageEditor";
import { TalkPlace } from "./place";

afterEach(() => document.body.replaceChildren());

it("is the title until someone puts the caret in the text, and again while the title is written", () => {
  document.body.innerHTML = '<div class="kasten-page"><textarea class="kasten-page-title"></textarea><div id="text"><div class="ProseMirror" tabindex="0"></div></div></div>';
  const title = document.querySelector("textarea")!;
  const words = document.querySelector<HTMLElement>(".ProseMirror")!;
  const end = { section: 4, block: 1 };
  let moved = () => {};
  const goTo = vi.fn();
  const talk = { spot: () => end, onSpot: (cb: () => void) => ((moved = cb), () => {}), goTo };
  const place = new TalkPlace({ current: { talk: () => talk } as unknown as PageEditorHandle }, { current: document.querySelector<HTMLElement>("#text") });
  const told = vi.fn();
  const stop = place.listen(told);

  expect(place.spot().section).toBe(0);
  title.focus();
  title.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
  moved();
  expect(place.spot().section).toBe(0);

  words.focus();
  words.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowUp", bubbles: true }));
  expect(told).toHaveBeenLastCalledWith(end);
  title.focus();
  expect(told).toHaveBeenLastCalledWith({ section: 0, block: 0 });
  stop();
});
