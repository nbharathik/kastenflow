// Every kind of view in a tab that is hidden and shown again: it draws what it
// drew before, and can be closed while it is hidden. A view that frees what it
// still draws from fails here. What a view must not lose meanwhile (undo, an
// open file, a scroll) is tested beside the view.

import { act, cleanup, render, waitFor } from "@testing-library/react";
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
  settings: [undefined],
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
};
const PLACES: Place[] = [...Object.entries(PATHS).flatMap(([view, paths]) => paths.map((path): Place => ({ view: view as CoreViewId, path }))), { view: "plugin:diagrams" }];

/** The view's tab and an empty one beside it, as a pane has them. */
function Tabs({ place, shown }: { place: Place; shown: boolean }) {
  const tab: Tab = { id: "kept", place, back: [], forward: [], pinned: false };
  const pane: Pane = { id: "pane", tabs: [tab, { ...tab, id: "other" }], active: shown ? "kept" : "other" };
  return <KeepAlive items={pane.tabs} active={pane.active} keep={1} canKeep={() => true} render={(each) => each.id === "kept" && <PaneBody pane={pane} tab={tab} fadeOnMount={false} setDropping={() => {}} />} />;
}

const OPENING = /\b(?:Opening|Loading)\b[^…]{0,30}…/;

/** What the view says, once it has read what it draws and says the same for a moment. */
async function settled(root: HTMLElement): Promise<string> {
  let last = "";
  let since = performance.now();
  await waitFor(
    () => {
      const now = root.textContent ?? "";
      if (now !== last || now === "" || OPENING.test(now) || root.querySelector('[aria-busy="true"]')) since = performance.now();
      last = now;
      expect(performance.now() - since).toBeGreaterThan(300);
    },
    { timeout: 40_000 },
  );
  return last;
}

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
  expect(before).not.toContain("This view ran into a problem");
  await act(async () => view.rerender(<Tabs place={place} shown={false} />));
  await act(async () => view.rerender(<Tabs place={place} shown />));
  expect(await settled(view.container)).toBe(before);
  await act(async () => view.rerender(<Tabs place={place} shown={false} />));
  view.unmount();
});
