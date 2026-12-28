import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { dayFrom, longDay } from "../../../lib/dates";
import { useShell } from "../../../lib/store";
import { AppShell } from "../../../shell/AppShell";
import { dayDraft } from "../../workspace/drafts";
import { COMMANDS } from "../../workspace/overlays/commands";
import { loadNotePage } from "../../workspace/page/LazyNotePage";
import { sessionsOn } from "../../workspace/page/open-page";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { derive } from "../../workspace/store-layout";
import { initialLayout } from "../../workspace/tabs";
import { journalPath, journalPlace } from "../day-path";
import { TodayStrip } from "./TodayStrip";

const PROJECT = "projects/trip/_project.md";
const today = dayFrom(0);
const yesterday = dayFrom(-1);
const earlier = dayFrom(-3);
const mine = dayFrom(-5);
const day = (title: string, words: string) => `---\ntitle: "${title}"\ntype: journal\n---\n${words}\n`;
const SEED: Record<string, string> = {
  [PROJECT]: "---\ntitle: Seaside trip\ntype: project\n---\nPlans.\n",
  "projects/other/_project.md": "---\ntitle: Other thing\ntype: project\n---\n",
  [journalPath(earlier, "trip")]: day(earlier, "Booked the ferry."),
  [journalPath(earlier, "other")]: day(earlier, "Elsewhere."),
  [journalPath(mine)]: day(mine, "My own day."),
  "projects/trip/journal/2026/2026-10-02.md": day("2026-10-02", "Packed."),
  "projects/other/journal/2026/2026-10-02.md": day("2026-10-02", "Elsewhere."),
  "journal/2026/2026-10-02.md": day("2026-10-02", "My own October day."),
  "library/page.md": "---\ntitle: A page\n---\nText.\n",
};

let vault: MemoryVault;
const state = () => useWorkspace.getState();
const files = async () => (await vault.list()).map((n) => n.path);

// The view, its row of tabs and the editor are loaded when they are first shown.
beforeAll(async () => {
  await Promise.all([loadNotePage(), import("../JournalView"), import("./JournalTabs"), import("../../projects/overview/ProjectGone")]);
}, 60_000);

beforeEach(async () => {
  localStorage.clear();
  vault = new MemoryVault(SEED);
  useWorkspace.setState({ client: null, ready: false, notes: [], ...derive(initialLayout()), stack: [], stackOpen: false, recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, paletteOpen: false, gallery: null });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** The project's page, and from there its tab. */
async function openJournal() {
  render(<AppShell connect={async () => ({ client: vault })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await waitFor(() => expect(state().ready).toBe(true));
  act(() => state().openPath(PROJECT));
  fireEvent.click(await screen.findByRole("tab", { name: "Journal" }, { timeout: 20_000 }));
  return screen.findByRole("complementary", { name: "Days" });
}
const rows = (days: HTMLElement) => [...days.querySelectorAll<HTMLElement>("[data-day]")].map((el) => el.dataset.day);
const run = (id: string) => act(async () => void COMMANDS.find((c) => c.id === id)!.run());

describe("a project's journal", () => {
  it("is a tab of the project: today as a full page, its own days beside it, and no file for looking", async () => {
    const before = await files();
    const days = await openJournal();
    expect(state().place).toEqual(journalPlace("trip"));
    const title = (await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 })) as HTMLTextAreaElement;
    expect(title.value).toBe(longDay(today));
    const tabs = screen.getByRole("tablist", { name: "Views of Seaside trip" });
    expect(within(tabs).getByRole("tab", { name: "Journal" }).getAttribute("aria-selected")).toBe("true");
    // The days of this project, not the other's or the person's own.
    expect(rows(days)).toEqual([today, yesterday, earlier, ...(earlier === "2026-10-02" ? [] : ["2026-10-02"])].filter((d) => d <= today));
    expect(days.textContent).toContain("Booked the ferry.");
    expect(days.textContent).not.toMatch(/Elsewhere|My own/);
    await act(async () => new Promise((done) => setTimeout(done, 400)));
    expect(await files()).toEqual(before);
  });

  it("makes the day in the project's folder with the first words, and the editor goes on", async () => {
    await openJournal();
    await screen.findByRole("textbox", { name: "Page title" }, { timeout: 20_000 });
    const editor = await vi.waitFor(() => document.querySelector<HTMLElement>(".kasten-journal .ProseMirror") ?? Promise.reject(new Error("no editor")), { timeout: 20_000 });
    const session = sessionsOn(dayDraft(today, "trip"))[0]!;
    await act(async () => session.editBody("Tickets are here"));
    await expect.poll(async () => (await vault.read(journalPath(today, "trip")).catch(() => null))?.text).toContain("Tickets are here");
    expect(await files()).not.toContain(journalPath(today));
    await act(async () => new Promise((done) => setTimeout(done, 50)));
    expect(document.querySelector(".kasten-journal .ProseMirror")).toBe(editor);
  });

  it("stays in the project from day to day, and goes back to its page", async () => {
    await openJournal();
    await run("prev-day");
    expect(state().place).toEqual({ view: "journal", path: journalPath(yesterday, "trip") });
    expect(await screen.findByText("Nothing was written on this day.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Next day" }));
    expect(state().place.path).toBe(journalPath(today, "trip"));
    await run("prev-day");
    fireEvent.click(await screen.findByRole("button", { name: "Write in this day" }));
    await expect.poll(files).toContain(journalPath(yesterday, "trip"));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    expect(state().place.path).toBe(journalPath(today, "trip"));
    fireEvent.click(screen.getByRole("tab", { name: "Overview" }));
    expect(state().place).toEqual({ view: "page", path: PROJECT });
  });

  it("is named and marked as the project: the tab, the window, the path and the sidebar", async () => {
    await openJournal();
    await waitFor(() => expect(document.title).toContain("Seaside trip"));
    expect(screen.getAllByRole("tab", { name: /Seaside trip/ })[0]!.getAttribute("aria-selected")).toBe("true");
    const sidebar = screen.getByRole("navigation", { name: "Sidebar" });
    const marked = [...sidebar.querySelectorAll<HTMLElement>("[aria-current]")].map((el) => el.textContent);
    expect(marked.some((text) => text?.includes("Seaside trip"))).toBe(true);
    expect(marked.some((text) => text?.startsWith("Journal"))).toBe(false);
    const path = screen.getByRole("navigation", { name: "Where you are" });
    expect(within(path).getByText("Seaside trip")).toBeTruthy();
  });

  it("opens from a link to one of its days, and says so when the project is gone", async () => {
    render(<AppShell connect={async () => ({ client: vault })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    await waitFor(() => expect(state().ready).toBe(true));
    act(() => state().openPath("projects/trip/journal/2026/2026-10-02.md"));
    expect(state().place.view).toBe("journal");
    expect(await screen.findByRole("tablist", { name: "Views of Seaside trip" }, { timeout: 20_000 })).toBeTruthy();
    act(() => state().go(journalPlace("gone")));
    expect(await screen.findByText(/This project could not be found/)).toBeTruthy();
  });
});

describe("Today in projects", () => {
  beforeEach(async () => {
    await state().connect({ client: vault });
  });

  it("shows a chip for each project with a note on a vault day, and writes nothing", async () => {
    const save = vi.spyOn(vault, "saveBody");
    const append = vi.spyOn(vault, "journalAppend");
    const before = (await vault.read("journal/2026/2026-10-02.md")).text;
    render(<TodayStrip path="journal/2026/2026-10-02.md" />);
    const strip = await screen.findByRole("navigation", { name: /in projects/i });
    expect(within(strip).getAllByRole("button").map((b) => b.textContent)).toEqual(["Other thing", "Seaside trip"]);
    fireEvent.click(within(strip).getByRole("button", { name: "Seaside trip" }));
    expect(state().place).toEqual({ view: "journal", path: "projects/trip/journal/2026/2026-10-02.md" });
    expect(save).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
    expect((await vault.read("journal/2026/2026-10-02.md")).text).toBe(before);
  });

  it("shows nothing for a day no project wrote in, or for a page that is not a vault day", async () => {
    const { container, rerender } = render(<TodayStrip path="journal/2026/2026-10-05.md" />);
    await act(async () => {});
    expect(container.textContent).toBe("");
    for (const path of ["projects/trip/journal/2026/2026-10-02.md", dayDraft("2026-10-02", "trip"), "library/page.md"]) {
      rerender(<TodayStrip path={path} />);
      await act(async () => {});
      expect(container.textContent).toBe("");
    }
  });
});
