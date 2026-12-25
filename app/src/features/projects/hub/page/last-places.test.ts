import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { Happened, HappenedPage } from "../../../../lib/vault/happened-types";
import { MemoryVault } from "../../../workspace/preview/memory-vault";
import { useWorkspace } from "../../../workspace/store";
import { undoLast } from "../../../workspace/undo";
import { changeProjectState } from "../../state/state-actions";
import { statusOfProps } from "../../state/status";
import { goOnOf, whereOf } from "./go-on";
import { hearWriting, lastPlaces, REST_MS, spotIn } from "./last-places";
import { look, lookedAt } from "./looked";
import { pauseProject } from "./pause";
import { sinceOf } from "./since";

const PLAN = "projects/trip/pages/plan.md";
const TRIP = "projects/trip/_project.md";
let vault: MemoryVault;
const state = () => useWorkspace.getState();
const text = async (path: string) => (await vault.read(path)).text;

beforeEach(async () => {
  localStorage.clear();
  document.body.innerHTML = "";
  vault = new MemoryVault({ [TRIP]: "---\nid: 01TRIP\ntitle: Trip\ntype: project\nstatus: Active\ncustom: kept\n---\nA trip.\n", [PLAN]: "---\nid: 01PLAN\ntitle: Plan\n---\nWords.\n" });
  await state().connect({ client: vault });
});
afterEach(() => void vi.useRealTimers());

test("a line is found under its heading, also when two headings read the same", () => {
  const root = document.createElement("div");
  root.innerHTML = "<p>Before</p><h2>Methods</h2><p>One</p><h2>Methods</h2><ul><li><p>The second <b>sample</b></p></li></ul>";
  expect(spotIn(root, root.querySelector("b")!.firstChild)).toEqual({ heading: "Methods", nth: 2, words: "The second sample" });
  expect(spotIn(root, root.querySelector("p")!.firstChild)).toEqual({ words: "Before" });
  expect(spotIn(root, root.querySelector("h2")!.firstChild)).toEqual({ heading: "Methods", nth: 1 });
  expect(spotIn(root, null)).toEqual({});
  expect(whereOf({ heading: "Methods", words: "The second sample" })).toBe("under Methods: The second sample");
});

test("typing in a tab is remembered, typing in a filter is not", () => {
  vi.useFakeTimers();
  const stop = hearWriting();
  state().openPath(PLAN);
  document.body.innerHTML = '<div class="kasten-pane"><div data-scroll-root><input id="filter"><div class="ProseMirror"><h2>Days</h2><p id="line">Buy a map</p></div></div></div>';
  document.querySelector("#filter")!.dispatchEvent(new Event("input", { bubbles: true }));
  vi.advanceTimersByTime(REST_MS);
  expect(lastPlaces()).toEqual([]);
  const line = document.querySelector("#line")!;
  document.getSelection()!.setPosition(line.firstChild, 3);
  line.dispatchEvent(new Event("input", { bubbles: true }));
  vi.advanceTimersByTime(REST_MS);
  expect(lastPlaces()).toMatchObject([{ path: PLAN, id: "01PLAN", heading: "Days", words: "Buy a map" }]);
  stop();
});

test("a moved page is found by its id, and what is gone is left out", () => {
  const { notes } = state();
  const known = { notes, files: new Map([["a.pdf", { title: "A paper", icon: "" }]]), reading: [{ path: "a.pdf", page: 4, pages: 9, at: 5 }, { path: "a.pdf", page: 1, pages: 9, at: 9 }], opened: [TRIP] };
  const places = [{ path: "old.md", id: "01PLAN", heading: "Days", at: 2 }, { path: "gone.md", at: 7 }];
  expect(goOnOf(places, known).map((g) => [g.title, g.where])).toEqual([["A paper", "page 4 of 9"], ["Plan", "under Days"]]);
  // Nothing typed or read here yet: the pages opened last.
  expect(goOnOf([], { ...known, reading: [] }).map((g) => g.title)).toEqual(["Trip"]);
});

test("news are what agents did since the project was looked at, never the person's own work", () => {
  const page = (title: string, by: HappenedPage["by"], at: number, kind = "page"): HappenedPage => ({ path: `projects/trip/pages/${title}.md`, title, icon: null, kind, project: "trip", at, day: "2026-10-11", by, agents: by === "you" ? [] : ["Helper"], commit: null, what: "text", words: 1 });
  const happened = {
    written: [page("New", "agent", 50), page("Board", "agent", 60, "board"), page("Old", "agent", 5), page("Mine", "you", 70)],
    changed: [page("Shared", "both", 40)],
    done: [{ text: "Buy a map", path: PLAN, title: "Plan", project: "trip", day: "2026-10-11", at: 30, agent: "Helper", commit: null, task: false }],
  } as unknown as Happened;
  const since = sinceOf(happened, () => 10).get("trip")!;
  expect(since.text).toBe("1 page added, 1 whiteboard added, 1 changed, 1 to-do done");
  expect(since.list.map((t) => t.title)).toEqual(["Board", "New", "Shared", "Buy a map"]);
  expect(sinceOf(happened, () => 100).size).toBe(0);
});

test("a project never looked at counts from when this began", () => {
  const before = Date.now();
  expect(lookedAt()("trip")).toBeGreaterThanOrEqual(before);
  look("trip", before + 5000);
  expect(lookedAt()("trip")).toBe(before + 5000);
});

test("a pause is one change with one Undo, and going on takes its day away", async () => {
  const page = () => state().notes.find((n) => n.path === TRIP)!;
  expect(await pauseProject(page(), "2030-02-01", " under\nreview ")).toBe(true);
  expect(page().props).toMatchObject({ status: "Paused", paused_until: "2030-02-01", paused_for: "under review" });
  expect(await text(TRIP)).toContain("custom: kept");
  expect(state().toasts.at(-1)?.text).toMatch(/^“Trip” is paused until /);
  await undoLast();
  expect(await text(TRIP)).not.toContain("paused_");
  expect(statusOfProps(page().props)).toBe("Active");
  await pauseProject(page(), "2030-02-01", "");
  await changeProjectState(page(), { status: "Active" });
  expect(await text(TRIP)).not.toContain("paused_");
});
