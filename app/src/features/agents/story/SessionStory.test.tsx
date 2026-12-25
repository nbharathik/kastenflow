// A session's story: found and undone in few clicks, kept without touching the vault.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import type { ChangedFile, CommitInfo, Proposal, SessionInfo, Undone, UndonePage } from "../../../lib/vault/types";
import { useReview } from "../../review/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { useLookedAt } from "./looked-at";
import { SessionStory } from "./SessionStory";

const PLAN = "library/plan.md";
const LIST = "library/list.md";
const commit = (id: string, time: number, summary: string, undoes: string | null = null): CommitInfo => ({ id, summary, message: "", author: "agent:codex", time, agent: true, session: undoes ? null : "S", op: null, approvedBy: null, undoes });

class StoryVault extends MemoryVault {
  override readonly kind = "vault" as never;
  log = [commit("c3", 3e6, "append: Plan"), commit("c2", 2e6, "tags: 2 notes"), commit("c1", 1e6, "edit: List")];
  files: Record<string, ChangedFile[]> = {
    c3: [{ path: PLAN, before: "Go.\n", after: "Go.\n\nPack **light**.\n" }],
    c2: [
      { path: PLAN, before: "Go\n", after: "Go.\n" },
      { path: LIST, before: "a\n", after: "b\n" },
    ],
    c1: [{ path: LIST, before: "0\n", after: "a\n" }],
  };
  waiting: Proposal[] = [];
  override async history(): Promise<CommitInfo[]> {
    return this.log;
  }
  override async sessions(): Promise<SessionInfo[]> {
    return [{ id: "S", client: "codex", started: 1, last: 2, commits: 3, undone: false }];
  }
  override async commitChanges(id: string): Promise<ChangedFile[]> {
    return this.files[id] ?? [];
  }
  override async proposals(): Promise<Proposal[]> {
    return this.waiting;
  }
  undo(...ids: string[]): Undone {
    this.log = [...ids.map((id) => commit(`u${id}`, 4e6, "undo: x", id)), ...this.log];
    return { reverted: ids, conflict: null };
  }
  override async undoCommit(id: string): Promise<Undone> {
    return this.undo(id);
  }
  override async undoSessionPage(_s: string, path: string): Promise<UndonePage> {
    return { ...this.undo(path === PLAN ? "c3" : "c1"), together: 1 };
  }
}

let vault: StoryVault;
beforeEach(async () => {
  localStorage.clear();
  useLookedAt.setState({ vaults: {} });
  vault = new StoryVault({ [PLAN]: "---\ntitle: Plan\n---\nGo.\n", [LIST]: "---\ntitle: List\n---\nb\n" });
  useWorkspace.setState({ client: vault, notes: await vault.list(), toasts: [] });
  useReview.setState({ proposals: [], loaded: false, error: null });
});
afterEach(cleanup);

const show = async () => {
  render(<SessionStory session="S" client="codex" />);
  return screen.findByRole("region", { name: "What codex changed" });
};
const toasts = () => useWorkspace.getState().toasts;

it("tells the work by page, and draws a change as the page reads", async () => {
  const story = await show();
  expect(within(story).getByText("3 changes on 2 pages")).toBeTruthy();
  fireEvent.click(within(story).getByRole("button", { name: /^Plan/ }));
  expect(within(story).getByText("light").tagName).toBe("STRONG");
  expect(within(story).getByText("light").closest("ins")).toBeTruthy();
});

it("undoes a page, leaves shared changes and offers them whole, and can put it all back", async () => {
  const story = await show();
  await act(async () => fireEvent.click(within(story).getByRole("button", { name: "Undo the changes in Plan" })));
  expect(await within(story).findByText(/One change here also changed another page/)).toBeTruthy();
  expect(toasts().at(-1)).toMatchObject({ text: "Undid 1 change in “Plan”", action: { label: "Undo the undo" } });
  const undo = vi.spyOn(vault, "undoCommit");
  await act(async () => fireEvent.click(within(story).getByRole("button", { name: "Undo it on every page" })));
  expect(undo.mock.calls.map(([id]) => id)).toEqual(["c2"]);
  await act(async () => void toasts().at(-1)!.action!.run());
  await waitFor(() => expect(undo.mock.calls.at(-1)).toEqual(["uc2"]));
});

it("undoes one change, and says where it stopped", async () => {
  vi.spyOn(vault, "undoCommit").mockResolvedValue({ reverted: [], conflict: { commit: "c3", summary: "append: Plan", path: PLAN, detail: "It was edited since" } });
  const story = await show();
  fireEvent.click(within(story).getByRole("button", { name: /^Plan/ }));
  const change = within(story).getByRole("article", { name: /^Added text/ });
  await act(async () => fireEvent.click(within(change).getByRole("button", { name: "Undo" })));
  expect((await within(change).findByRole("alert")).textContent).toContain("The undo stopped at “append: Plan”");
  expect(toasts()).toEqual([]);
});

it("keeps what was looked at on this computer only, and folds it away", async () => {
  const writes = vi.spyOn(vault, "saveBody");
  const story = await show();
  fireEvent.click(within(story).getByRole("button", { name: "Keep the changes in Plan" }));
  expect(within(story).queryByRole("button", { name: /^Plan/ })).toBeNull();
  expect(within(story).getByText("3 changes on 2 pages · 2 to look at")).toBeTruthy();
  fireEvent.click(within(story).getByRole("button", { name: "Keep all" }));
  expect(within(story).getByText("You have looked at everything here.")).toBeTruthy();
  expect(writes).not.toHaveBeenCalled();
  cleanup();
  const again = await show();
  fireEvent.click(within(again).getByRole("button", { name: /Kept or undone/ }));
  expect(within(again).getByRole("button", { name: /^Plan/ })).toBeTruthy();
});

it("lists what waits with the page it is about, to accept or reject", async () => {
  vault.waiting = [{ id: "p1", created: new Date(5e6).toISOString(), session: "S", client: "codex", status: "pending", op: { kind: "append" }, target: { path: PLAN, title: "Plan" }, reason: "It is long", note: null, diff: "", before: "Go.\n", after: "Go.\nMore.\n", decided: null, decidedBy: null }];
  const accept = vi.spyOn(vault, "acceptProposal").mockImplementation(async () => void (vault.waiting = []));
  const story = await show();
  fireEvent.click(await within(story).findByRole("button", { name: /^Plan.*1 waiting/ }));
  await act(async () => fireEvent.click(within(story).getByRole("button", { name: "Accept" })));
  expect(accept).toHaveBeenCalledWith("p1");
});
