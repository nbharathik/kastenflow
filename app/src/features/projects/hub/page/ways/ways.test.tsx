import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import type { ProjectSummary } from "../../../../../lib/vault/project-types";
import type { NoteMeta } from "../../../../../lib/vault/types";
import { useWorkspace } from "../../../../workspace/store";
import { taskKeys } from "../../../tasks/model";
import type { ProjectItem } from "../item";
import type { HubActions, WayProps } from "../way-props";
import { BoardWay } from "./BoardWay";
import { CardsWay } from "./CardsWay";
import { columnBeside, columnsOf, pauseWords, statusWord } from "./columns";

const TODAY = "2026-05-20";
const none = { open: 0, done: 0, overdue: 0 };
const item = (folder: string, status: string, more: Partial<ProjectItem> = {}): ProjectItem => {
  const path = `projects/${folder}/_project.md`;
  const known = ["Active", "Paused", "Done"].includes(status);
  const note = { path, id: folder, title: folder, kind: "project", icon: null, cover: null, parent: null, project: folder, tags: [], modified: 1, created: null, updated: null, excerpt: "", words: 0, props: { status }, locked: false } as NoteMeta;
  const s = { path, folder, id: folder, title: folder, icon: null, summary: null, archived: false, status: known ? status : "Other", health: null, nextAction: null, lastReview: null, reviewAfter: null, reviewDue: false, tasks: none, checklist: none, latest: null, lastUpdate: null, notes: 0, boards: 0, decks: 0, diagrams: 0 } as unknown as ProjectSummary;
  return { folder, title: folder, s, note, due: null, dueKey: "due", start: null, tags: [], steps: [], next: null, guessed: false, recent: [], last: null, fixed: null, proposals: 0, standing: null, need: null, ...more };
};
const actions = () => ({ open: vi.fn(), menu: vi.fn(), peek: vi.fn(), edit: vi.fn(), moved: vi.fn() }) satisfies HubActions;
const props = (items: ProjectItem[], acts: HubActions, more: Partial<WayProps> = {}): WayProps => ({ items, groups: [{ id: "all", name: "", items }], group: "none", today: TODAY, now: Date.parse(TODAY), keys: taskKeys(null), beside: null, actions: acts, ...more });
const card = (name: string) => screen.getByRole("button", { name: `Open ${name}` });

const setProjectState = vi.fn();
beforeEach(() => {
  setProjectState.mockReset();
  useWorkspace.setState({ client: { setProjectState } as never, notes: [] });
});
afterEach(cleanup);

test("the board has a column for each status, a person's own among them, and leaves out what is archived", () => {
  const away = item("away", "Active");
  const columns = columnsOf([item("a", "Active"), item("b", "Waiting"), { ...away, s: { ...away.s, archived: true } }], new Map([["a", "Done"]]), TODAY);
  expect(columns.map((c) => [c.id, c.items.map((i) => i.folder)])).toEqual([["Active", []], ["Paused", []], ["Done", ["a"]], ["Waiting", ["b"]]]);
  // A card does not go to a status the app cannot write.
  expect(columnBeside(columns, "Done", 1)).toBeNull();
  expect(columnBeside(columns, "Waiting", -1)?.id).toBe("Done");
});

test("a pause says what it waits for, and is over on its day", () => {
  const paused = item("a", "Paused");
  const until = (day: string) => ({ ...paused, note: { ...paused.note!, props: { status: "Paused", paused_until: day, paused_for: "under review" } } });
  expect(pauseWords(until("2026-05-21"), TODAY)).toBe("until tomorrow, under review");
  expect(statusWord(until(TODAY), TODAY)).toBe("Active");
  expect(pauseWords(until(TODAY), TODAY)).toBeNull();
  expect(pauseWords(paused, TODAY)).toBeNull();
});

test("a card shows the picture that is a page's cover, which the page names from where it lies", async () => {
  // Every card is near the screen.
  vi.stubGlobal("IntersectionObserver", undefined);
  const assetThumb = vi.fn(async () => undefined);
  const path = "projects/a/pages/trip.md";
  useWorkspace.setState({ client: { setProjectState, assetThumb } as never, notes: [{ ...item("a", "Active").note!, path, kind: "page", title: "Trip", cover: "../../../assets/sea.jpg" }] });
  render(<CardsWay {...props([item("a", "Active", { recent: [{ path, title: "Trip", icon: null, kind: "page", modified: 1 }] })], actions())} />);
  await waitFor(() => expect(assetThumb).toHaveBeenCalledWith("assets/sea.jpg", expect.any(Number)));
  vi.unstubAllGlobals();
});

test("one tab stop, the arrows and the letters serve all the cards", () => {
  const acts = actions();
  render(<CardsWay {...props([item("a", "Active", { due: "2026-05-18" }), item("b", "Active")], acts)} />);
  expect(card("b").tabIndex).toBe(-1);
  act(() => card("a").focus());
  fireEvent.keyDown(card("a"), { key: "ArrowRight" });
  expect(document.activeElement).toBe(card("b"));
  fireEvent.keyDown(card("b"), { key: "a" });
  fireEvent.keyDown(card("b"), { key: " " });
  fireEvent.keyDown(card("b"), { key: "Enter" });
  expect(acts.edit).toHaveBeenCalledWith("b", "step");
  expect(acts.peek).toHaveBeenCalledWith("b");
  expect(acts.open).toHaveBeenCalledWith("b", "here");
  expect(screen.getByText("2 days late")).toBeTruthy();
  fireEvent.keyDown(card("b"), { key: "x" });
  expect(screen.getByRole("checkbox", { name: "Pick b" }).getAttribute("aria-checked")).toBe("true");
});

test("Shift with an arrow moves a card at once, and a refused change puts it back", async () => {
  let refuse: (err: Error) => void = () => {};
  setProjectState.mockReturnValue(new Promise((_, no) => (refuse = no)));
  render(<BoardWay {...props([item("a", "Active"), item("b", "Active")], actions())} />);
  const column = (name: RegExp) => within(screen.getByRole("region", { name }));
  act(() => card("a").focus());
  fireEvent.keyDown(card("a"), { key: "ArrowRight", shiftKey: true });
  expect(column(/^Paused/).getByRole("button", { name: "Open a" })).toBe(document.activeElement);
  expect(setProjectState).toHaveBeenCalledWith("projects/a/_project.md", { status: "Paused" });
  refuse(new Error("no"));
  await waitFor(() => expect(column(/^Active/).getByRole("button", { name: "Open a" })).toBeTruthy());
});

test("a card is dragged to another column by the mouse, from anywhere on it that is not a button", async () => {
  setProjectState.mockReturnValue(new Promise(() => {}));
  render(<BoardWay {...props([item("a", "Active"), item("b", "Paused")], actions())} />);
  const paused = card("b").closest<HTMLElement>("[data-column]")!;
  const mouse = { pointerId: 1, pointerType: "mouse", button: 0, buttons: 1 };
  fireEvent.pointerDown(card("a"), { ...mouse, clientX: 5, clientY: 5 });
  fireEvent.pointerMove(paused, { ...mouse, clientX: 60, clientY: 40 });
  fireEvent.pointerUp(paused, { ...mouse, buttons: 0, clientX: 60, clientY: 40 });
  await waitFor(() => expect(setProjectState).toHaveBeenCalled());
  expect(within(paused).getByRole("button", { name: "Open a" })).toBeTruthy();
});
