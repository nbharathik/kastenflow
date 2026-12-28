import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import type { ChangedFile, CommitInfo, SessionInfo, Undone } from "../../lib/vault/types";
import { AppShell } from "../../shell/AppShell";
import { usePrefs } from "../workspace/prefs";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { showSession } from "./session-request";
import { useReview } from "./store";

const SEED = { "library/paper.md": "---\ntitle: Paper draft\n---\nWe match by date.\n" };

const now = new Date();
/** Today or `daysAgo` days before, at `hour` local time. */
const at = (hour: number, daysAgo = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, hour).getTime();

function commit(id: string, time: number, extra: Partial<CommitInfo> = {}): CommitInfo {
  return { id, summary: `edit: ${id}`, message: "", author: "Ada", time, agent: false, session: null, op: null, approvedBy: null, undoes: null, ...extra };
}

const agent = { agent: true, author: "agent:claude-code", session: "S1" };

/** The preview vault with a git-like history and one agent session. */
class HistoryVault extends MemoryVault {
  commits: CommitInfo[] = [
    commit("u1", at(12), { summary: "undo: edit: Old plan", undoes: "c0" }),
    commit("c4", at(11), { ...agent, summary: "edit: Paper draft", op: "propose_edit", approvedBy: "ada" }),
    commit("c3", at(10), { ...agent, summary: "append: Paper draft", op: "append" }),
    commit("h1", at(9, 1), { summary: "edit: Welcome" }),
  ];
  runs: SessionInfo[] = [{ id: "S1", client: "claude-code", started: at(10), last: at(11), commits: 2, undone: false }];
  undone: Undone = { reverted: ["c4"], conflict: { commit: "c3", summary: "append: Paper draft", path: "library/paper.md", detail: "It was edited on the same lines after the session" } };

  override async history(path: string | null, limit = 100): Promise<CommitInfo[]> {
    return path ? super.history(path, limit) : this.commits.slice(0, limit);
  }

  override async sessions(): Promise<SessionInfo[]> {
    return this.runs.map((s) => this.withTrust(s));
  }

  override async commitChanges(rev: string): Promise<ChangedFile[]> {
    if (rev !== "c3") return [];
    return [
      { path: "library/paper.md", before: "We match by date.\n", after: "We match by date.\nThen by size.\n" },
      { path: "library/gone.md", before: "Old.\n", after: null },
    ];
  }

  override async undoSession(): Promise<Undone> {
    return this.undone;
  }

  undoneCommits: string[] = [];

  override async undoCommit(commit: string): Promise<Undone> {
    this.undoneCommits.push(commit);
    return commit === "h1" ? { reverted: ["h1"], conflict: null } : { reverted: [], conflict: { commit, summary: "append: Paper draft", path: "library/paper.md", detail: "It was edited on the same lines after this change" } };
  }
}

let vault: HistoryVault;

async function openHistory() {
  // The sidebar pins a few views; this one is pinned so its button is there to click.
  usePrefs.setState({ navPinned: ["history"] });
  render(<AppShell connect={async () => ({ client: vault })} />);
  const sidebar = await screen.findByRole("navigation", { name: "Sidebar" });
  fireEvent.click(within(sidebar).getByRole("button", { name: "History" }));
  await screen.findByRole("heading", { level: 1, name: /History/ });
  return screen.findByRole("tabpanel");
}

const row = (panel: HTMLElement, text: string) => within(panel).getByText(text).closest("button")!;

beforeEach(() => {
  localStorage.clear();
  vault = new HistoryVault(SEED);
  useWorkspace.setState({ client: null, ready: false, notes: [], place: { view: "home" }, back: [], forward: [], recent: [], toasts: [] });
  useShell.setState({ sidebarOpen: true, focusMode: false, paletteOpen: false, shortcutsOpen: false, panels: [], sourceOpen: false });
  useReview.setState({ proposals: [], loaded: false, error: null });
});
afterEach(cleanup);

describe("History", () => {
  it("lists every change by day with its author and badges", async () => {
    const panel = await openHistory();
    await within(panel).findByText("Welcome");
    expect(within(panel).getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Today", "Yesterday"]);
    const approved = row(panel, "approved by ada");
    expect(within(approved).getByText("claude-code")).toBeTruthy();
    expect(approved.textContent).toContain("Edited");
    // An undo: what it undid, the "undo" badge, and who did it.
    const undo = row(panel, "Old plan");
    expect(undo.textContent).toContain("Undid a change (edited)");
    expect(within(undo).getByText("undo")).toBeTruthy();
    expect(within(undo).getByText("Ada")).toBeTruthy();
    expect(row(panel, "Welcome").textContent).toContain("Ada");
  });

  it("reads a commit's files only when it is opened, and opens notes that still exist", async () => {
    const changes = vi.spyOn(vault, "commitChanges");
    const panel = await openHistory();
    const append = await waitFor(() => within(panel).getByText("Added text").closest("button")!);
    expect(changes).not.toHaveBeenCalled();

    await act(async () => fireEvent.click(append));
    expect(changes).toHaveBeenCalledTimes(1);
    expect(changes).toHaveBeenCalledWith("c3");
    const added = await within(panel).findByText("Then by size.");
    expect(added.className).toContain("kr-add");
    expect(within(panel).getByText("removed")).toBeTruthy();
    // A trashed or moved note's path is plain text; one that exists opens.
    expect(within(panel).queryByRole("button", { name: "library/gone.md" })).toBeNull();
    // A note that exists shows its title and opens.
    fireEvent.click(within(panel).getByRole("button", { name: "Paper draft" }));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "library/paper.md" });
  });

  it("undoes one change in the desktop app, and says when it cannot", async () => {
    Object.defineProperty(vault, "kind", { value: "vault" });
    const panel = await openHistory();
    const welcome = await waitFor(() => row(panel, "Welcome"));
    await act(async () => fireEvent.click(welcome));
    await act(async () => fireEvent.click(await within(panel).findByRole("button", { name: "Undo this change" })));
    expect(vault.undoneCommits).toEqual(["h1"]);
    const said = useWorkspace.getState().toasts.at(-1)!;
    expect(said.text).toBe("Undid “Welcome”");
    // The notice takes the undo back: the change that undid it is undone.
    vault.commits = [commit("u2", at(13), { summary: "undo: edit: Welcome", undoes: "h1" }), ...vault.commits];
    vi.spyOn(vault, "undoCommit").mockImplementationOnce(async (id) => (vault.undoneCommits.push(id), { reverted: [id], conflict: null }));
    await act(async () => said.action!.run());
    expect(vault.undoneCommits).toEqual(["h1", "u2"]);
    expect(useWorkspace.getState().toasts.at(-1)!.text).toBe("Put back “Welcome”");
    vault.commits = vault.commits.slice(1);

    await act(async () => fireEvent.click(row(panel, "Welcome")));
    await act(async () => fireEvent.click(within(panel).getByText("Added text").closest("button")!));
    await act(async () => fireEvent.click(await within(panel).findByRole("button", { name: "Undo this change" })));
    expect((await within(panel).findByRole("alert")).textContent).toBe("Not undone: library/paper.md changed since (it was edited on the same lines after this change).");
    // An undo is not undone again from here.
    await act(async () => fireEvent.click(row(panel, "Old plan")));
    expect(within(panel).queryAllByRole("button", { name: "Undo this change" })).toHaveLength(1);
    // The vault can go back to any point, that one too.
    expect(within(panel).getAllByRole("button", { name: "Restore everything to this point…" })).toHaveLength(2);
  });

  it("finds changes by note, word or agent, and clears the filter", async () => {
    const panel = await openHistory();
    await within(panel).findByText("Welcome");
    const rows = () => [...panel.querySelectorAll("li")].map((li) => li.querySelector("button")!.textContent);
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Find a change" }), { target: { value: "paper" } });
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Find a change" }), { target: { value: "" } });
    fireEvent.click(within(within(panel).getByRole("group", { name: "Made by" })).getByRole("button", { name: /Agents/ }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(rows().every((text) => text!.includes("claude-code"))).toBe(true);
    fireEvent.click(within(within(panel).getByRole("group", { name: "Made by" })).getByRole("button", { name: "You" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    fireEvent.change(within(panel).getByRole("searchbox", { name: "Find a change" }), { target: { value: "nothing like it" } });
    await within(panel).findByText("No changes match.");
    fireEvent.click(within(panel).getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(rows()).toHaveLength(4));
  });

  it("offers no undo of one change in the browser preview", async () => {
    const panel = await openHistory();
    await act(async () => fireEvent.click(await waitFor(() => row(panel, "Welcome"))));
    expect(within(panel).queryByRole("button", { name: "Undo this change" })).toBeNull();
  });

  it("shows the first 100 commits, then more", async () => {
    vault.commits = Array.from({ length: 150 }, (_, i) => commit(`k${i}`, at(12) - i * 60_000, { summary: `edit: Note ${i}` }));
    const history = vi.spyOn(vault, "history");
    const panel = await openHistory();
    await within(panel).findByText("Note 0");
    expect(panel.querySelectorAll("li")).toHaveLength(100);
    fireEvent.click(within(panel).getByRole("button", { name: "Show more" }));
    expect(panel.querySelectorAll("li")).toHaveLength(150);
    expect(within(panel).queryByRole("button", { name: "Show more" })).toBeNull();
    expect(history).toHaveBeenCalledWith(null, 300);
  });

  it("looks further back by itself until it finds the page, and says when there is no more", async () => {
    vault.commits = Array.from({ length: 1000 }, (_, i) => commit(`k${i}`, at(12) - i * 60_000, { summary: i === 990 ? "edit: Needle" : `edit: Note ${i}` }));
    const panel = await openHistory();
    await within(panel).findByText("Note 0");
    const find = within(panel).getByRole("searchbox", { name: "Find a change" });
    fireEvent.change(find, { target: { value: "needle" } });
    await within(panel).findByText("No changes match in the ones read so far.");
    fireEvent.click(within(panel).getByRole("button", { name: "Look further back" }));
    expect(within(panel).getByText("Looking further back…")).toBeTruthy();
    await within(panel).findByText("Needle");
    fireEvent.change(find, { target: { value: "not there at all" } });
    await within(panel).findByText("No changes match.");
  });

  it("undoes a session after explaining it, and shows where it stopped", async () => {
    const undo = vi.spyOn(vault, "undoSession");
    const history = vi.spyOn(vault, "history");
    const list = vi.spyOn(vault, "list");
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: /Agent sessions/ }));
    const panel = screen.getByRole("tabpanel");
    fireEvent.click(await within(panel).findByRole("button", { expanded: false, name: /claude-code/ }));
    // What it did, by page, from the history list.
    fireEvent.click(await within(panel).findByRole("button", { expanded: false, name: /Paper draft/ }));
    expect(within(panel).getByText("Added text")).toBeTruthy();

    fireEvent.click(await within(panel).findByRole("button", { name: "Undo session" }));
    const ask = within(panel).getByRole("alertdialog", { name: "Undo this session?" });
    expect(document.activeElement).toBe(within(ask).getByRole("button", { name: "Cancel" }));
    expect(ask.textContent).toContain(
      "Reverts this session's 2 changes as new commits. Later edits you made are kept; if one conflicts the undo stops and tells you.",
    );
    const reads = history.mock.calls.length;
    const listed = list.mock.calls.length;

    await act(async () => fireEvent.click(within(ask).getByRole("button", { name: "Undo session" })));
    expect(undo).toHaveBeenCalledWith("S1");
    const stopped = await within(panel).findByRole("alert");
    expect(stopped.textContent).toContain("The undo stopped at “append: Paper draft”, after reverting 1 change.");
    expect(stopped.textContent).toContain("library/paper.md: It was edited on the same lines after the session");
    expect(history.mock.calls.length).toBeGreaterThan(reads);
    expect(list.mock.calls.length).toBeGreaterThan(listed);

    fireEvent.click(within(stopped).getByRole("button", { name: "Open the note" }));
    expect(useWorkspace.getState().place).toEqual({ view: "page", path: "library/paper.md" });
  });

  it("says how many changes a clean undo reverted", async () => {
    vault.undone = { reverted: ["c4", "c3"], conflict: null };
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: /Agent sessions/ }));
    const panel = screen.getByRole("tabpanel");
    fireEvent.click(await within(panel).findByRole("button", { expanded: false, name: /claude-code/ }));
    fireEvent.click(await within(panel).findByRole("button", { name: "Undo session" }));
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Undo session" })));
    expect(await within(panel).findByText("Reverted 2 changes.")).toBeTruthy();
    // The notice offers the way back.
    expect(useWorkspace.getState().toasts.at(-1)).toMatchObject({ text: "Undid 2 changes by claude-code", action: { label: "Undo the undo" } });
  });

  it("says who made a change and why, with the way to the whole session", async () => {
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: "Changes" }));
    const panel = screen.getByRole("tabpanel");
    await within(panel).findByText("approved by ada");
    await act(async () => fireEvent.click(row(panel, "approved by ada")));
    expect(within(panel).getByText("claude-code asked for this, and ada approved it.")).toBeTruthy();
    fireEvent.click(within(panel).getByRole("button", { name: "See all it did" }));
    expect((await screen.findByRole("tab", { name: /Agent sessions/ })).getAttribute("aria-selected")).toBe("true");
  });

  it("opens the session a page asks for", async () => {
    render(<AppShell connect={async () => ({ client: vault })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    act(() => showSession("S1"));
    const tab = await screen.findByRole("tab", { name: /Agent sessions/ });
    await waitFor(() => expect(tab.getAttribute("aria-selected")).toBe("true"));
    const panel = screen.getByRole("tabpanel");
    expect(await within(panel).findByRole("button", { expanded: true, name: /claude-code/ })).toBeTruthy();
    expect(await within(panel).findByRole("button", { expanded: false, name: /Paper draft/ })).toBeTruthy();
  });

  it("trusts a session for an hour, and stops trusting it", async () => {
    const trust = vi.spyOn(vault, "trustSession").mockImplementation(async () => void (vault.runs = [{ ...vault.runs[0]!, trustedUntil: Date.now() + 3_600_000 }]));
    const untrust = vi.spyOn(vault, "untrustSession").mockImplementation(async () => void (vault.runs = [{ ...vault.runs[0]!, trustedUntil: null }]));
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: /Agent sessions/ }));
    const panel = screen.getByRole("tabpanel");
    fireEvent.click(await within(panel).findByRole("button", { expanded: false, name: /claude-code/ }));
    expect(within(panel).getByText(/this session's changes do not wait for you/).textContent).toContain("Locked notes, templates, hidden folders and very large writes stay protected");
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Trust for an hour" })));
    expect(trust).toHaveBeenCalledWith("S1", 60);
    expect(await screen.findByText(/its big changes no longer wait for you/)).toBeTruthy();
    // It comes from the vault, so it is still there when the view is opened anew.
    expect(await within(panel).findByText(/Trusted until/)).toBeTruthy();
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Stop trusting" })));
    expect(untrust).toHaveBeenCalledWith("S1");
    await waitFor(() => expect(within(panel).queryByText(/Trusted until/)).toBeNull());
  });

  it("shows only the changes of a project, an agent or a day that is picked", async () => {
    vault.commits.push(commit("p1", at(8, 1), { summary: "edit: Plan" }));
    const all = vault.history.bind(vault);
    const history = vi.spyOn(vault, "history").mockImplementation(async (path, limit) => (path === "projects/trip" ? vault.commits.filter((c) => c.id === "p1") : all(path, limit)));
    await vault.create({ kind: "project", title: "Trip", date: "2026-10-01" });
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: "Changes" }));
    const panel = screen.getByRole("tabpanel");
    await within(panel).findByText("Welcome");
    const pick = async (menu: string, choice: string) => {
      fireEvent.click(within(panel).getByRole("button", { name: "Filter the changes" }));
      fireEvent.click(await screen.findByRole("menuitem", { name: menu }));
      fireEvent.click(await screen.findByRole("menuitemcheckbox", { name: choice }));
    };
    const subjects = () => [...panel.querySelectorAll("li [data-change] > :first-child")].map((el) => el.textContent);
    await pick("Agent", "claude-code");
    await waitFor(() => expect(subjects()).toEqual(["Paper draft", "Paper draft"]));
    fireEvent.click(within(panel).getByRole("button", { name: "Remove filter: claude-code" }));
    await pick("Day", "Yesterday");
    await waitFor(() => expect(subjects()).toEqual(["Welcome", "Plan"]));
    await pick("Project", "Trip");
    await waitFor(() => expect(subjects()).toEqual(["Plan"]));
    expect(history).toHaveBeenCalledWith("projects/trip", 300);
  });

  const session = async (panel: HTMLElement) => fireEvent.click(await within(panel).findByRole("button", { expanded: false, name: /claude-code/ }));

  it("still says until when after a reload of the window, and stops trusting where trusting is", async () => {
    await vault.trustSession("S1", 60);
    vault.runs = [...vault.runs, { ...vault.runs[0]!, id: "S2", client: "codex" }];
    await vault.trustSession("S2", 60);
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: /Agent sessions/ }));
    const panel = screen.getByRole("tabpanel");
    await session(panel);
    expect(within(panel).getAllByText(/^Trusted until/)).toHaveLength(2);
    expect(within(panel).getByRole("button", { name: "Trust for another hour" })).toBeTruthy();
    await act(async () => fireEvent.click(within(panel).getByRole("button", { name: "Stop trusting" })));
    // The other session keeps its trust.
    await waitFor(() => expect(within(panel).getAllByText(/^Trusted until/)).toHaveLength(1));
    expect(Object.keys(await vault.trustedSessions())).toEqual(["S2"]);
    expect(within(panel).getByRole("button", { name: "Trust for an hour" })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: "Stop trusting" })).toBeNull();
    expect(await screen.findByText(/This claude-code session is no longer trusted/)).toBeTruthy();
  });

  it("lets the trust in a session that was undone be stopped", async () => {
    await vault.trustSession("S1", 60);
    vault.runs = [{ ...vault.runs[0]!, undone: true }];
    await openHistory();
    fireEvent.click(screen.getByRole("tab", { name: /Agent sessions/ }));
    const panel = screen.getByRole("tabpanel");
    await session(panel);
    expect(within(panel).getByRole("button", { name: "Stop trusting" })).toBeTruthy();
    expect(within(panel).queryByRole("button", { name: /^Trust for/ })).toBeNull();
  });
});
