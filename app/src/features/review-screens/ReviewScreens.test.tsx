// The review screens against the preview vault: what they list, what is left
// out, a project's review, that opening one writes nothing, the weekly reminder
// (off until switched on), marking a review done and "Save as note".

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { dayFrom, shortDay } from "../../lib/dates";
import type { Happened, HappenedAsk, VaultClient } from "../../lib/vault/types";
import { useTaskRows } from "../dashboard/task-rows";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { derive } from "../workspace/store-layout";
import { useWorkspace } from "../workspace/store";
import { initialLayout } from "../workspace/tabs";
import { tabFace } from "../../shell/tab-face";
import { happenedPage as page, happenedTodo as todo, nothingHappened } from "./happened-fixture";
import { useHeldReviews } from "./held";
import { isReviewPath } from "./place";
import { currentReview, useReviewPrefs, type ReviewPrefs } from "./review-prefs";
import { ReviewBanner } from "./ReviewBanner";
import { ReviewScreens } from "./ReviewScreens";

const TODAY = dayFrom(0);
const TASK_TAG = "name: task\ncolor: green\nproperties:\n  - {key: status, type: select, options: [Todo, Doing, Done]}\n  - {key: due, type: date}\n";
const card = (title: string, day: number) => `---\ntitle: ${title}\ntype: card\ncreated: ${dayFrom(day)}T09:00:00\n---\nBody.\n`;

const SEED = {
  "tags/task.yaml": TASK_TAG,
  "inbox/kiln.md": card("Kiln notes", -1),
  "inbox/glaze.md": card("Glaze recipe", -2),
  "projects/kiln/_project.md": `---\ntitle: Kiln\ntype: project\nprops:\n  status: Active\n  review_after: ${dayFrom(-2)}\n---\nThe kiln project.\n`,
  "projects/garden/_project.md": `---\ntitle: Garden\ntype: project\nprops:\n  status: Active\n  review_after: ${dayFrom(20)}\n---\nThe garden.\n`,
  "library/plans.md": `---\ntitle: Plans\ntype: page\n---\n- [ ] Call the mason @${dayFrom(-3)}\n- [ ] Order glaze @${TODAY}\n- [ ] Someday\n`,
  "library/fire.md": `---\ntitle: Fire the tile\ntype: page\ntags: [task]\nprops:\n  status: Todo\n  due: ${dayFrom(-1)}\n---\nBody.\n`,
  "library/clay.md": `---\ntitle: Pick the clay\ntype: page\ntags: [decision]\ncreated: ${dayFrom(-2)}T09:00:00\n---\nGrey.\n`,
  "library/mixed.md": `---\ntitle: Mixed the glaze\ntype: page\ntags: [task]\nprops:\n  status: Done\n---\nBody.\n`,
};

/** Every call that could write to the vault, noted by name. */
const WRITERS = new Set(["create", "capture", "saveBody", "updateProps", "setTags", "setProjectState", "move", "moveToInbox", "trash", "convert", "rename", "journal", "applyTemplate", "append", "replaceSection", "setMeta", "addToBoard", "createBoard", "createCollection", "updateCollection", "duplicate", "restore", "commitEdits", "saveAsset", "applySetup", "setupSkills", "addKit"]);

function watched(vault: MemoryVault): { client: VaultClient; calls: string[] } {
  const calls: string[] = [];
  const client = new Proxy(vault, {
    get(target, prop) {
      const value = Reflect.get(target, prop) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        if (WRITERS.has(String(prop))) calls.push(String(prop));
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  return { client: client as unknown as VaultClient, calls };
}

let vault: MemoryVault;

/** Opens a review; `happened` is what the vault answers (null: a vault too old to be asked). */
async function open(path: string | undefined, { seed = SEED, happened = null }: { seed?: Record<string, string>; happened?: ((ask: HappenedAsk) => Promise<Happened>) | null } = {}) {
  vault = new MemoryVault(seed);
  Object.defineProperty(vault, "happened", { value: happened ?? undefined, configurable: true });
  const { client, calls } = watched(vault);
  useWorkspace.setState({ client, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
  render(<ReviewScreens path={path} />);
  return calls;
}

beforeEach(() => {
  localStorage.clear();
  useReviewPrefs.setState({ saved: {} });
  useTaskRows.setState({ rows: null });
  useHeldReviews.setState({ of: {} });
});
afterEach(cleanup);

/** A group of a list, such as Written. */
const group = (name: string) => screen.getByRole("rowgroup", { name });
const noGroup = (name: string) => expect(screen.queryByRole("rowgroup", { name })).toBeNull();
const settled = () => waitFor(() => expect(within(group("Past their day")).getByText("Call the mason")).toBeTruthy());

const WEEK = (): Happened => ({
  ...nothingHappened(dayFrom(-6), TODAY),
  written: Array.from({ length: 12 }, (_, i) => page(`library/new-${i}.md`, `New ${i}`, dayFrom(-1))),
  changed: [page("library/plans.md", "Plans", dayFrom(-2), { by: "agent", agents: ["claude-code"], what: "properties" })],
  done: [todo("Order clay", "library/plans.md", "Plans", dayFrom(-1))],
  projects: [{ folder: "kiln", path: "projects/kiln/_project.md", title: "Kiln", icon: null, written: 1, changed: 2, done: 0, moves: ["Status: Active to Paused"] }],
  agents: [{ client: "claude-code", paths: ["library/plans.md"], done: 0 }],
  begun: [page("library/clay.md", "Pick the clay", dayFrom(-2), { words: 1 })],
  trashed: 2,
});

describe("the daily review", () => {
  it("lists the open ends and what is due", async () => {
    await open(undefined);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Daily review");
    expect(within(group("Inbox")).getByText("2 notes wait in the Inbox")).toBeTruthy();
    // To-dos and projects are read a moment later.
    await settled();
    expect(within(group("Past their day")).getByText("Fire the tile")).toBeTruthy();
    expect(within(group("Due today")).getByText("Order glaze")).toBeTruthy();
    expect(within(group("Due today")).queryByText("Someday")).toBeNull();
    await waitFor(() => expect(within(group("Projects due for review")).getByText("Kiln")).toBeTruthy());
    expect(within(group("Projects due for review")).queryByText("Garden")).toBeNull();
    // A decision from two days ago is not today's.
    noGroup("Decisions");
  });

  it("writes nothing to the vault by being opened", async () => {
    const calls = await open(undefined);
    const before = JSON.stringify((await vault.list()).map((n) => [n.path, n.modified]));
    await settled();
    await waitFor(() => expect(within(group("Projects due for review")).getByText("Kiln")).toBeTruthy());
    expect(calls).toEqual([]);
    expect(JSON.stringify((await vault.list()).map((n) => [n.path, n.modified]))).toBe(before);
    // Not even a journal day for today; and no choice is stored.
    expect((await vault.list()).some((n) => n.kind === "journal")).toBe(false);
    expect(localStorage.getItem("kasten.reviews")).toBeNull();
  });

  it("says so when everything is quiet", async () => {
    await open(undefined, { seed: { "tags/task.yaml": TASK_TAG }, happened: async () => nothingHappened(TODAY, TODAY) });
    await waitFor(() => expect(screen.getByText("Nothing needs a look.")).toBeTruthy());
    noGroup("Past their day");
  });

  it("marks a project reviewed from its row, and Undo puts the day back", async () => {
    await open(undefined);
    const button = await screen.findByRole("button", { name: "Mark Kiln reviewed", hidden: true });
    await act(async () => fireEvent.click(button));
    await waitFor(async () => expect((await vault.read("projects/kiln/_project.md")).meta.props.last_review).toBe(TODAY));
    expect((await vault.read("projects/kiln/_project.md")).meta.props.review_after).toBeUndefined();
    await waitFor(() => noGroup("Projects due for review"));
    useWorkspace.getState().toasts.at(-1)!.action!.run();
    await waitFor(async () => expect((await vault.read("projects/kiln/_project.md")).meta.props.review_after).toBe(dayFrom(-2)));
  });
});

describe("the weekly review", () => {
  it("shows what happened in groups, with who and what, and folds a long one", async () => {
    const asked: HappenedAsk[] = [];
    await open("weekly", { happened: async (ask) => (asked.push(ask), WEEK()) });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Weekly review");
    await waitFor(() => expect(within(group("Written")).getByText("New 7")).toBeTruthy());
    expect(asked).toEqual([{ since: "week", project: null }]);
    expect(within(group("Written")).queryByText("New 8")).toBeNull();
    fireEvent.click(within(group("Written")).getByText("and 4 more"));
    expect(within(group("Written")).getByText("New 11")).toBeTruthy();
    expect(group("Changed").textContent).toMatch(/by claude-code.*properties/);
    expect(within(group("Done")).getByText("Order clay")).toBeTruthy();
    expect(group("Projects").textContent).toContain("Status: Active to Paused");
    expect(within(group("Agents")).getByRole("button", { name: "Plans" })).toBeTruthy();
    expect(within(group("Begun and left")).getByText("1 word")).toBeTruthy();
    expect(screen.getByText(/2 went to the trash/)).toBeTruthy();
    noGroup("Journal");
  });

  it("still tells the task pages finished when the vault cannot say what happened", async () => {
    await open("weekly");
    await waitFor(() => expect(within(group("Decisions")).getByText("Pick the clay")).toBeTruthy());
    expect(within(group("Done")).getByText("Mixed the glaze")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says plainly when it cannot be read, and tries again", async () => {
    let broken = true;
    await open("weekly", {
      happened: async () => {
        if (broken) throw new Error("the history is locked");
        return WEEK();
      },
    });
    expect((await screen.findByRole("alert")).textContent).toContain("What happened could not be read: the history is locked");
    broken = false;
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(group("Written")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves rows and whole groups out of the note, and keeps that and the answers while the window is open", async () => {
    await open("weekly", { happened: async () => WEEK() });
    await waitFor(() => expect(group("Written")).toBeTruthy());
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep all of Written in the note" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Keep New 3 in the note" }));
    expect(screen.getByRole("checkbox", { name: "Keep all of Written in the note" }).getAttribute("aria-checked")).toBe("mixed");
    fireEvent.change(screen.getByRole("textbox", { name: "What went well?" }), { target: { value: "The glaze held." } });
    cleanup();
    render(<ReviewScreens path="weekly" />);
    expect((screen.getByRole("textbox", { name: "What went well?" }) as HTMLTextAreaElement).value).toBe("The glaze held.");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save as note" })));
    await waitFor(async () => expect((await vault.list()).some((n) => n.title === `${TODAY} Weekly review`)).toBe(true));
    const { text } = await vault.read((await vault.list()).find((n) => n.title === `${TODAY} Weekly review`)!.path);
    expect(text).toContain("## What went well?\n\nThe glaze held.");
    expect(text).toContain("## Written (1)\n\n- New 3,");
  });

  it("is driven by the keys: Space leaves the row out", async () => {
    await open("weekly", { happened: async () => WEEK() });
    await waitFor(() => expect(group("Changed")).toBeTruthy());
    const list = screen.getByRole("grid", { name: "What happened" });
    list.focus();
    fireEvent.keyDown(list, { key: "ArrowDown" });
    fireEvent.keyDown(list, { key: " " });
    expect(screen.getByRole("checkbox", { name: "Keep New 0 in the note" }).getAttribute("aria-checked")).toBe("false");
  });

  it("offers a reminder that is off until switched on, and keeps the choice", async () => {
    await open("weekly");
    const box = screen.getByRole("checkbox", { name: "Remind me to do the weekly review" }) as HTMLInputElement;
    expect(box.checked).toBe(false);
    expect((screen.getByRole("combobox", { name: "Reminder day" }) as HTMLSelectElement).disabled).toBe(true);
    fireEvent.click(box);
    expect(currentReview().remind).toBe(true);
    fireEvent.change(screen.getByRole("combobox", { name: "Reminder day" }), { target: { value: "1" } });
    expect(currentReview()).toMatchObject({ remind: true, weekday: 1 });
    fireEvent.click(box);
    expect(currentReview().remind).toBe(false);
  });

  it("has no reminder for the daily review", async () => {
    await open("daily");
    expect(screen.queryByRole("group", { name: "Weekly reminder" })).toBeNull();
  });
});

describe("the review of a project", () => {
  const since = dayFrom(-12);
  const mine = (): Happened => ({ ...nothingHappened(since, TODAY), project: "kiln", changed: [page("projects/kiln/_project.md", "Kiln", dayFrom(-1), { kind: "project", project: "kiln" })] });

  it("opens at its path, for the days since the last review, with only the project's own", async () => {
    const asked: HappenedAsk[] = [];
    await open("project:kiln", { happened: async (ask) => (asked.push(ask), mine()) });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Review of Kiln");
    await waitFor(() => expect(within(group("Changed")).getByText("Kiln")).toBeTruthy());
    expect(asked).toEqual([{ since: "review", project: "kiln" }]);
    expect(screen.getByText(new RegExp(shortDay(since)))).toBeTruthy();
    noGroup("Inbox");
    noGroup("Past their day");
    expect(screen.getByRole("textbox", { name: "What is the next step?" })).toBeTruthy();
  });

  it("does not list the project itself, and says how it moved, in the note too", async () => {
    const row = { folder: "kiln", path: "projects/kiln/_project.md", title: "Kiln", icon: null, written: 0, changed: 0, done: 0, moves: ["Status: Active to Paused"] };
    await open("project:kiln", { happened: async () => ({ ...nothingHappened(since, TODAY), project: "kiln", projects: [row] }) });
    expect(await screen.findByText("Status: Active to Paused")).toBeTruthy();
    noGroup("Projects");
    expect(screen.queryByText("Nothing needs a look.")).toBeNull();
    expect(screen.queryByText(/Nothing was written/)).toBeNull();
    const kept = new Set((await vault.list()).map((n) => n.path));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save as note" })));
    const made = async () => (await vault.list()).find((n) => !kept.has(n.path));
    await waitFor(async () => expect(await made()).toBeTruthy());
    expect((await vault.read((await made())!.path)).text).toContain("Status: Active to Paused.");
  });

  it("goes on showing the same days once it is marked reviewed", async () => {
    const asked: string[] = [];
    await open("project:kiln", { happened: async (ask) => (asked.push(ask.since), mine()) });
    await waitFor(() => expect(group("Changed")).toBeTruthy());
    fireEvent.change(screen.getByRole("combobox", { name: "Next review" }), { target: { value: "month" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Mark reviewed" })));
    await waitFor(async () => expect((await vault.read("projects/kiln/_project.md")).meta.props.last_review).toBe(TODAY));
    await waitFor(() => expect(asked.at(-1)).toBe(since));
    expect(group("Changed")).toBeTruthy();
  });

  it("says so when the project is gone", async () => {
    await open("project:nowhere");
    expect(screen.getByText("This project is no longer here.")).toBeTruthy();
  });

  it("names its tab, and stays open in a saved window only while there is such a project", async () => {
    await open("project:kiln");
    const { notes } = useWorkspace.getState();
    expect(tabFace({ view: "reviews", path: "project:kiln" }, notes).title).toBe("Review of Kiln");
    expect(["weekly", "daily", "project:kiln", "project:nowhere", "library/gone.md"].map((p) => isReviewPath(p, notes))).toEqual([true, true, true, false, false]);
  });
});

describe("marking a review done, and saving it", () => {
  it("notes the day in this window, says no review has been done before, and Undo takes it back", async () => {
    await open("weekly");
    expect(screen.getByText(/No weekly review yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark the weekly review done" }));
    expect(currentReview().last.weekly).toBe(TODAY);
    expect((screen.getByRole("button", { name: "Marked done today" }) as HTMLButtonElement).disabled).toBe(true);
    useWorkspace.getState().toasts.at(-1)!.action!.run();
    expect(currentReview().last.weekly).toBeNull();
  });

  it("words a review long ago as a date, not a failure", async () => {
    useReviewPrefs.getState().set("Browser preview", { last: { daily: null, weekly: dayFrom(-12) } });
    await open("weekly");
    expect(screen.getByText(/No weekly review since/)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("knows a review saved as a page on another computer, and the newer day counts", async () => {
    const saved = { ...SEED, "library/week.md": `---\nid: 01J8WEEK000000000000000001\ntype: page\ntitle: Week\nprops:\n  review: weekly\n  date: ${dayFrom(-1)}\n---\nDone.\n` };
    await open("weekly", { seed: saved });
    expect(screen.getByText(/Last weekly review: yesterday/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Mark the weekly review done" }));
    expect(screen.getByText(/marked done for today/)).toBeTruthy();
    useWorkspace.getState().toasts.at(-1)!.action!.run();
    expect(await screen.findByText(/Last weekly review: yesterday/)).toBeTruthy();
  });

  it("saves a normal page only when asked, and not before", async () => {
    const calls = await open("weekly");
    await settled();
    expect(calls).toEqual([]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save as note" })));
    await waitFor(async () => expect((await vault.list()).some((n) => n.title === `${TODAY} Weekly review`)).toBe(true));
    expect(calls.filter((c) => c === "create")).toHaveLength(1);
    const made = (await vault.list()).find((n) => n.title === `${TODAY} Weekly review`)!;
    expect(made.kind).toBe("page");
    expect((await vault.read(made.path)).text).toContain("- 2 notes wait in the Inbox");
    expect(currentReview().last.weekly).toBe(TODAY);
  });
});

describe("the reminder on Home", () => {
  const banner = () => screen.queryByRole("status", { name: "Weekly review reminder" });

  async function home(prefs: Partial<ReviewPrefs>) {
    vault = new MemoryVault(SEED);
    useWorkspace.setState({ client: vault, ready: true, notes: await vault.list(), ...derive(initialLayout()), stack: [], recent: [], toasts: [] });
    useReviewPrefs.getState().set("Browser preview", prefs);
    render(<ReviewBanner />);
  }

  it("is not there while the reminder is off", async () => {
    await home({});
    expect(banner()).toBeNull();
  });

  it("shows once on, with the day of the last review in words, and Not today puts it off", async () => {
    // Every weekday has come by now if the reminder is set to today.
    await home({ remind: true, weekday: new Date().getDay() });
    const shown = await screen.findByRole("status", { name: "Weekly review reminder" });
    expect(shown.textContent).toContain("Time for the weekly review. No weekly review yet.");
    fireEvent.click(within(shown).getByRole("button", { name: "Not today" }));
    expect(banner()).toBeNull();
    expect(currentReview().snoozed).toBe(TODAY);
  });

  it("is quiet once the week's review is marked", async () => {
    await home({ remind: true, weekday: new Date().getDay(), last: { daily: null, weekly: TODAY } });
    expect(banner()).toBeNull();
  });

  it("starts the weekly review", async () => {
    await home({ remind: true, weekday: new Date().getDay() });
    fireEvent.click(within(await screen.findByRole("status", { name: "Weekly review reminder" })).getByRole("button", { name: "Start" }));
    expect(useWorkspace.getState().place).toEqual({ view: "reviews", path: "weekly" });
  });
});
