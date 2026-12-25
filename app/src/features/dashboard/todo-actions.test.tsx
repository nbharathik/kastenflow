// A to-do changed from a list is the one that was meant, also when its page
// changes in between: ticking one that repeats writes a line under it, and an
// agent may write above it while a day is typed.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { stampDay } from "../../lib/dates";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { undoLast } from "../workspace/undo";
import { useTaskRows } from "./task-rows";
import { setTaskDay, tickTask } from "./todo-actions";
import { TodoList } from "./TodoList";
import { fetchPutOff } from "../../lib/later";

// Fetched while the window rests; here at once, so that a press shows what it opens.
beforeAll(fetchPutOff);

const PATH = "library/home.md";
const HEAD = "---\ntitle: Home\n---\n";
let vault: MemoryVault;

/** A vault with this page; its writes take a moment, as on a disk. */
async function open(body: string): Promise<void> {
  vault = new MemoryVault({ [PATH]: HEAD + body });
  const write = vault.setTask.bind(vault);
  vi.spyOn(vault, "setTask").mockImplementation(async (...args) => {
    await new Promise((done) => setTimeout(done, 20));
    return write(...args);
  });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useTaskRows.getState().load();
}
const body = async () => (await vault.read(PATH)).text.replace(/^---\n[^]*?---\n/, "");
const row = (words: string) => useTaskRows.getState().rows!.find((r) => r.text.includes(words))!;
const toasts = () => useWorkspace.getState().toasts.map((t) => t.text);
/** An agent writes the page anew. */
async function rewritten(text: string): Promise<void> {
  await vault.saveBody(PATH, text, (await vault.read(PATH)).hash);
}

beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 12) }));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("ticking", () => {
  it("ticks the to-do pressed, right after one whose next line moved it", async () => {
    await open("- [ ] Water every monday @2026-12-21\n- [ ] Milk\n- [ ] Bread\n");
    const [water, milk, bread] = [row("Water"), row("Milk"), row("Bread")];
    const all = [tickTask(water), tickTask(milk), tickTask(bread)];
    // Shown at once, before any of them is written.
    expect(useTaskRows.getState().rows!.every((r) => r.done)).toBe(true);
    await Promise.all(all);
    expect(await body()).toBe("- [x] Water every monday @2026-12-21\n- [ ] Water every monday @2026-12-28\n- [x] Milk\n- [x] Bread\n");
    expect(toasts()).toEqual([expect.stringContaining("Comes back")]);
    await undoLast();
    await undoLast();
    await undoLast();
    expect(await body()).toBe("- [ ] Water every monday @2026-12-21\n- [ ] Milk\n- [ ] Bread\n");
  });

  it("leaves the list standing still until the ticking pauses, so that a click meets what it was meant for", async () => {
    await open("- [ ] Water every monday @2026-12-21\n- [ ] Milk\n");
    render(<TodoList filter={() => true} empty="None" />);
    const boxes = () => screen.getAllByRole<HTMLInputElement>("checkbox").map((b) => `${b.checked ? "x" : "-"} ${b.getAttribute("aria-label")} | ${b.closest("li")!.querySelector(".kasten-task-day")!.getAttribute("title")!.split(".")[0]}`);
    const day = (iso: string) => stampDay(iso).split(".")[0];
    await act(async () => tickTask(row("Water")));
    expect(boxes()).toEqual([`x Water every monday | ${day("2026-12-21")}`, "- Milk | Give it a day"]);
    await expect.poll(boxes, { timeout: 3000 }).toEqual([`- Water every monday | ${day("2026-12-28")}`, "- Milk | Give it a day"]);
    // Taken back, it is there at once.
    await act(undoLast);
    expect(boxes()).toEqual([`- Water every monday | ${day("2026-12-21")}`, "- Milk | Give it a day"]);
  });

  it("keeps the pages in their places while the list is open, also the one just ticked in", async () => {
    await open("- [ ] Milk\n- [ ] Bread\n");
    const place = () => useTaskRows.getState().rows!.map((r) => r.text);
    render(<TodoList filter={() => true} empty="None" />);
    await act(async () => void (await useTaskRows.getState().load()));
    const before = place();
    const read = vault.tasks.bind(vault);
    vi.spyOn(vault, "tasks").mockImplementation(async () => {
      // The vault now names another page first, and a new one before it.
      const rows = await read();
      const other = (path: string, text: string) => ({ ...rows[0]!, path, text });
      return [other("library/new.md", "New"), other("library/other.md", "Other"), ...rows];
    });
    await act(async () => void (await useTaskRows.getState().load()));
    expect(place()).toEqual(["New", "Other", ...before]);
    vi.spyOn(vault, "tasks").mockImplementation(async () => (await read()).concat(useTaskRows.getState().rows!.slice(0, 2)));
    await act(async () => void (await useTaskRows.getState().load()));
    expect(place()).toEqual(["New", "Other", ...before]);
    // Opened anew, the page changed last is first again.
    cleanup();
    await useTaskRows.getState().load();
    expect(place()).toEqual([...before, "New", "Other"]);
  });

  it("leaves the page alone when the to-do is gone, or is one of two that say the same elsewhere", async () => {
    await open("- [ ] Milk\n- [ ] Tea\n");
    const [milk, tea] = [row("Milk"), row("Tea")];
    const now = "- [ ] Tea for two\n\nText\n\n- [ ] Milk\n- [ ] Milk\n";
    await rewritten(now);
    await tickTask(milk);
    expect(await body()).toBe(now);
    await tickTask(tea);
    expect(await body()).toBe(now);
    expect(toasts()).toEqual([expect.stringContaining("changed meanwhile")]);
  });
});

describe("a day changed in the list", () => {
  it("goes to the to-do whose field was opened, though a line was written above it", async () => {
    await open("- [ ] One @2026-12-22\n- [ ] Two @2026-12-22\n");
    const all = () => true;
    render(<TodoList filter={all} empty="None" />);
    fireEvent.click(await screen.findByRole("button", { name: /day of “One”/ }));
    fireEvent.change(await screen.findByRole("combobox"), { target: { value: "5 jan 2027" } });
    await act(async () => {
      await rewritten("- [ ] Zero @2026-12-22\n- [ ] One @2026-12-22\n- [ ] Two @2026-12-22\n");
      await useTaskRows.getState().load();
    });
    const field = screen.getByRole<HTMLInputElement>("combobox", { name: "Day of “One”" });
    expect(field.value).toBe("5 jan 2027");
    await act(async () => void fireEvent.keyDown(field, { key: "Enter" }));
    await expect.poll(body).toBe("- [ ] Zero @2026-12-22\n- [ ] One @2027-01-05\n- [ ] Two @2026-12-22\n");
    await act(undoLast);
    expect(await body()).toContain("- [ ] One @2026-12-22\n");
  });

  it("changes nothing when the to-do says something else by now", async () => {
    await open("- [ ] One @2026-12-22\n");
    const one = row("One");
    const now = "- [ ] Other @2026-12-22\n";
    await rewritten(now);
    await setTaskDay(one, "2027-01-05");
    expect(await body()).toBe(now);
    expect(toasts()).toEqual([expect.stringContaining("changed meanwhile")]);
  });
});
