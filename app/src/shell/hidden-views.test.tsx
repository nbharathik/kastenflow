// Every kind of view in a tab that is hidden and shown again: it still says all
// it said before, and can be closed while it is hidden. A view that frees what
// it still draws from fails here. What a view must not lose meanwhile (undo, an
// open file, a scroll) is tested beside the view.

import { act, cleanup, render } from "@testing-library/react";
import { loadSlides } from "@kasten-slides/wasm";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

import { mockReactFlow } from "../features/boards/canvas/test/flow-mocks";
import { loadNotePage } from "../features/workspace/page/LazyNotePage";
import { MemoryVault } from "../features/workspace/preview/memory-vault";
import { loadDevSamples } from "../features/workspace/preview/samples";
import { useWorkspace } from "../features/workspace/store";
import type { CoreViewId, Pane, Place, Tab } from "../features/workspace/tabs";
import { usePlugins } from "../plugins/registry";
import { KeepAlive } from "./KeepAlive";
import { PaneBody } from "./PaneBody";

// A browser keeps a deck's unsaved edits in IndexedDB, which this page does not have. That journal reads the deck as soon as its tab is shown.
vi.mock("../features/slides/kasten-host", async (load) => {
  const real = await load<typeof import("../features/slides/kasten-host")>();
  const nothing = async () => null;
  const done = async () => {};
  const recovery = { read: nothing, readAside: nothing, write: done, clear: done, keepAside: done };
  return { ...real, kastenHost: (...given: Parameters<typeof real.kastenHost>) => Object.assign(real.kastenHost(...given), { recovery }) };
});

/** The places of each kind of view, by path; a new kind has to be given one. A browser tab is never kept. */
const PATHS: Record<Exclude<CoreViewId, "web">, (string | undefined)[]> = {
  home: [undefined],
  page: ["library/zettelkasten-method.md"],
  inbox: [undefined, "triage"],
  journal: [undefined],
  calendar: [undefined],
  library: [undefined],
  tasks: [undefined],
  trash: [undefined],
  boards: [undefined, "projects/photo-organiser/boards/brainstorm.canvas"],
  slides: [undefined, "library/tool-use-in-language-models.deck"],
  tags: [undefined, "#project"],
  highlights: [undefined],
  chat: [undefined],
  history: [undefined],
  review: [undefined],
  import: [undefined],
  graph: [undefined],
  overview: ["projects/photo-organiser/_project.md"],
  collections: [undefined],
  projects: [undefined],
  references: [undefined],
  reviews: [undefined, "weekly"],
  published: [undefined],
  automations: [undefined, "automations/weekly-review.md"],
  agents: [undefined],
  skills: [undefined],
  search: [undefined],
};
const PLACES: Place[] = [...Object.entries(PATHS).flatMap(([view, paths]) => paths.map((path): Place => ({ view: view as CoreViewId, path }))), { view: "plugin:diagrams" }];

/** The view's tab and an empty one beside it, as a pane has them. */
function Tabs({ place, shown }: { place: Place; shown: boolean }) {
  const tab: Tab = { id: "kept", place, back: [], forward: [], pinned: false };
  const pane: Pane = { id: "pane", tabs: [tab, { ...tab, id: "other" }], active: shown ? "kept" : "other" };
  return <KeepAlive items={pane.tabs} active={pane.active} keep={1} canKeep={() => true} render={(each) => each.id === "kept" && <PaneBody tab={tab} fadeOnMount={false} />} />;
}

const OPENING = /\b(?:Opening|Loading)\b[^…]{0,30}…/;

/** The words of the view, piece by piece. */
function wordsOf(root: HTMLElement): string[] {
  const found: string[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) found.push(walker.currentNode.nodeValue ?? "");
  return found;
}

/** What the view says once it has loaded its code, has read what it draws, and says the same for a few turns (not for a while: a busy machine may do nothing meanwhile). */
async function settled(root: HTMLElement): Promise<string[]> {
  const start = performance.now();
  let last = "";
  for (let still = 0; still < 6; still += 1) {
    await act(() => new Promise((next) => setTimeout(next, 50)));
    await vi.dynamicImportSettled();
    const now = root.textContent ?? "";
    if (now === "" || now !== last || OPENING.test(now) || root.querySelector('[aria-busy="true"]')) still = -1;
    last = now;
    expect(performance.now() - start, "the view does not come to rest").toBeLessThan(50_000);
  }
  return wordsOf(root);
}

/** What was said before and is no longer. More may have come: the number of links to a card is known a little later. */
function gone(before: string[], after: string[]): string[] {
  const left = [...after];
  return before.filter((words) => {
    const at = left.indexOf(words);
    if (at >= 0) left.splice(at, 1);
    return at < 0;
  });
}

const problems = (root: HTMLElement) => [...root.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent);

beforeAll(async () => {
  // "Edited 2 minutes ago" goes on saying so.
  vi.useFakeTimers({ toFake: ["Date"] });
  mockReactFlow();
  // The big ones are loaded first, so that no test waits for them.
  await Promise.all([loadNotePage(), import("../features/slides/DeckView"), import("../features/boards/canvas/BoardCanvas")]);
  await loadSlides(readFileSync(join(import.meta.dirname, "../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));
  await usePlugins.getState().enable("diagrams");
  await useWorkspace.getState().connect({ client: new MemoryVault(await loadDevSamples()) });
}, 240_000);
afterAll(() => vi.useRealTimers());
afterEach(cleanup);

it.each(PLACES.map((place) => [`${place.view} ${place.path ?? ""}`.trim(), place] as const))("%s", async (_name, place) => {
  const view = render(<Tabs place={place} shown />);
  const before = await settled(view.container);
  expect(problems(view.container)).toEqual([]);
  await act(async () => view.rerender(<Tabs place={place} shown={false} />));
  await act(async () => view.rerender(<Tabs place={place} shown />));
  const after = await settled(view.container);
  expect(problems(view.container)).toEqual([]);
  expect(gone(before, after)).toEqual([]);
  await act(async () => view.rerender(<Tabs place={place} shown={false} />));
  view.unmount();
});
