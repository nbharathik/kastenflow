import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { useWorkspace } from "../features/workspace/store";
import type { NoteMeta } from "../lib/vault/types";
import { REST_MS } from "../ui/usePrefetch";
import { watchAhead } from "./watch-ahead";

let stop = () => {};
const ready = vi.fn();

const pointer = (type: string, id: string) => document.getElementById(id)!.dispatchEvent(new MouseEvent(type, { bubbles: true }));

beforeEach(() => {
  vi.useFakeTimers();
  ready.mockClear();
  useWorkspace.setState({ notes: [{ path: "library/atlas.md", title: "Atlas", kind: "page", project: null } as NoteMeta] });
  document.body.innerHTML = `
    <button data-ahead="library/plan.md"><i id="row"></i></button>
    <span id="link" data-wiki-link="Atlas#Maps|the maps" class="kasten-mention"></span>
    <span id="missing" data-wiki-link="Nowhere" class="kasten-mention"></span>
    <span data-wiki-link="Atlas" class="kasten-embed"><b id="head" class="kasten-embed-head"></b><b id="text"></b></span>
    <p id="plain"></p>`;
  stop = watchAhead(ready);
});
afterEach(() => {
  stop();
  vi.useRealTimers();
});

it("gets ready what the pointer rests on, and nothing it only passes", async () => {
  pointer("pointerover", "row");
  pointer("pointerover", "plain");
  await vi.advanceTimersByTimeAsync(REST_MS);
  expect(ready).not.toHaveBeenCalled();
  pointer("pointerover", "row");
  await vi.advanceTimersByTimeAsync(REST_MS);
  expect(ready).toHaveBeenCalledExactlyOnceWith("library/plan.md");
});

it("gets ready at once what is pressed, a page's links too", async () => {
  pointer("pointerdown", "link");
  await vi.advanceTimersByTimeAsync(0);
  expect(ready).toHaveBeenLastCalledWith("library/atlas.md");
  pointer("pointerdown", "head");
  await vi.advanceTimersByTimeAsync(0);
  expect(ready).toHaveBeenCalledTimes(2);
  for (const id of ["missing", "text", "plain"]) pointer("pointerdown", id);
  await vi.advanceTimersByTimeAsync(0);
  expect(ready).toHaveBeenCalledTimes(2);
});
