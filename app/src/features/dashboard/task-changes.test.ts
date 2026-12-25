// Several to-dos changed from a list are one change with one Undo, and none of
// them is changed when one cannot be.

import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast, useUndo } from "../workspace/undo";
import { dayTasks, statusTasks, tickTasks, type TaskPick } from "./task-changes";
import { useTaskRows } from "./task-rows";

const HOME = "library/home.md";
const WORK = "library/work.md";
const SHIP = "library/ship.md";
const HOME_BODY = "- [ ] Milk\n- [ ] Water every day @2026-12-21\n- [ ] Bread @2026-12-23 9:00\n";
const FILES = {
  [HOME]: `---\ntitle: Home\n---\n${HOME_BODY}`,
  [WORK]: "---\ntitle: Work\n---\n- [ ] Ring Ann\n",
  [SHIP]: "---\ntitle: Ship it\ntags: [task]\nprops:\n  status: Todo\n---\nWords\n",
};
let vault: MemoryVault;

const body = async (path: string) => (await vault.read(path)).text.replace(/^---\n[^]*?---\n/, "");
const rows = (...words: string[]) => useTaskRows.getState().rows!.filter((r) => words.some((w) => r.text.includes(w)));
const page = () => useWorkspace.getState().notes.find((n) => n.path === SHIP)!;
const pick = (words: string[], withPage = false): TaskPick => ({ todos: rows(...words), pages: withPage ? [page()] : [] });
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 12) });
  vault = new MemoryVault({ ...FILES });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  useUndo.setState({ done: [], undone: [] });
  await useTaskRows.getState().load();
});
afterEach(() => void vi.useRealTimers());

it("ticks three on two pages with one call and one step of Undo", async () => {
  const call = vi.spyOn(vault, "changeTasks");
  const ticking = tickTasks(pick(["Milk", "Water", "Ring"]), true);
  // Shown before it is written.
  expect(rows("Milk", "Water", "Ring").map((r) => r.done)).toEqual([true, true, true]);
  expect(await ticking).toBe(true);
  expect(call).toHaveBeenCalledTimes(1);
  expect(await body(HOME)).toBe("- [x] Milk\n- [x] Water every day @2026-12-21\n- [ ] Water every day @2026-12-25\n- [ ] Bread @2026-12-23 9:00\n");
  expect(await body(WORK)).toBe("- [x] Ring Ann\n");
  expect(toasts()).toEqual(["Ticked 3 to-dos"]);
  expect(useUndo.getState().done).toHaveLength(1);
  await undoLast();
  expect(await body(HOME)).toBe(HOME_BODY);
  expect(await body(WORK)).toBe("- [ ] Ring Ann\n");
});

it("puts the boxes and the status back when the change is refused", async () => {
  vi.spyOn(vault, "changeTasks").mockRejectedValue(new Error("No room"));
  const ticking = tickTasks(pick(["Milk", "Ring"], true), true);
  await expect.poll(() => rows("Milk", "Ring").every((r) => r.done) && page().props.status, { interval: 1 }).toBe("Done");
  expect(await ticking).toBe(false);
  expect(toasts()).toEqual(["No room"]);
  expect(page().props.status).toBe("Todo");
  await expect.poll(() => rows("Milk", "Ring").some((r) => r.done), { timeout: 3000 }).toBe(false);
  expect(useUndo.getState().done).toHaveLength(0);
});

it("changes none when one of them says something else by now", async () => {
  const picked = pick(["Milk", "Ring"]);
  await vault.saveBody(WORK, "- [ ] Ring Bob\n", (await vault.read(WORK)).hash);
  expect(await tickTasks(picked, true)).toBe(false);
  expect(await body(HOME)).toBe(HOME_BODY);
  expect(toasts()).toEqual([expect.stringContaining("changed meanwhile")]);
});

it("moves to-dos and a task page to a day, takes the day off, and takes each back", async () => {
  const moving = dayTasks(pick(["Milk", "Bread"], true), "2026-12-28");
  expect(rows("Milk", "Bread").map((r) => r.due)).toEqual(["2026-12-28", "2026-12-28"]);
  expect(page().props.due).toBe("2026-12-28");
  expect(await moving).toBe(true);
  expect(toasts()).toEqual(["Moved 3 to-dos to Monday"]);
  expect(await body(HOME)).toContain("- [ ] Bread @2026-12-28 9:00\n");
  expect((await vault.read(SHIP)).meta.props.due).toBe("2026-12-28");
  await useTaskRows.getState().load();
  expect(await dayTasks(pick(["Milk", "Bread"]), null)).toBe(true);
  expect(toasts().at(-1)).toBe("Took the day off 2 to-dos");
  expect(await body(HOME)).toBe("- [ ] Milk\n- [ ] Water every day @2026-12-21\n- [ ] Bread\n");
  await undoLast();
  expect(await body(HOME)).toContain("- [ ] Bread @2026-12-28 9:00\n");
});

it("sets a status on the task pages and ticks the to-dos when it is a finished one", async () => {
  expect(await statusTasks(pick(["Milk"], true), "Done", true)).toBe(true);
  expect(await body(HOME)).toContain("- [x] Milk\n");
  expect(page().props.status).toBe("Done");
  await undoLast();
  expect(await body(HOME)).toBe(HOME_BODY);
  expect(page().props.status).toBe("Todo");
});
