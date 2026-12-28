// The list of chats: its groups, the pinned ones, finding what was said in
// chats kept from an earlier run, renaming one that is not open, and the keys.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { ThreadSummary } from "../agent-types";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { usePins } from "../pins";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { groupChats, type ChatRow } from "./chat-rows";
import { ChatList } from "./ChatList";

let chat: Scripted;
const store = () => useChat.getState();
const names = () => [...document.querySelectorAll(".ui-row .ui-row-title")].map((el) => el.textContent);
const search = () => screen.getByRole("combobox", { name: "Search chats" });

const summary = (id: string, title: string, over: Partial<ThreadSummary> = {}): ThreadSummary => ({ id, title, updated: 1_700_000_000_000, status: "idle", provider: "Claude", model: "m", ...over });

async function show(threads: ThreadSummary[], onDone = () => {}) {
  chat.threadList = threads;
  for (const { id, title } of threads)
    chat.loads[id] = { ui: { v: 1, messages: [{ id: "m1", role: "user", text: title, context: [] }] }, status: "idle", seq: 1, plan: [], title, provider: "Claude", model: "m", queued: [] };
  const id = store().start({ open: true });
  await store().loadSaved();
  render(<ChatList active={id} onDone={onDone} />);
}

beforeEach(async () => {
  localStorage.clear();
  usePins.setState({ ids: [] });
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  await useWorkspace.getState().connect({ client: new MemoryVault({}) });
  await store().loadProviders();
});
afterEach(() => {
  vi.useRealTimers();
  cleanup();
});

describe("the groups", () => {
  it("puts the pinned first, in the order pinned, then by when a chat was last used", () => {
    const at = (day: string) => new Date(`${day}T12:00:00`).getTime();
    const row = (id: string, day: string, archived = false): ChatRow => ({ id, title: id, streaming: false, empty: false, asked: true, status: "idle", archived, updated: at(day) });
    const rows = [row("now", "2026-03-10"), row("week", "2026-03-04"), row("edge", "2026-03-03"), row("kept", "2026-01-01", true), row("away", "2026-01-01", true), row("top", "2026-02-01")];
    expect(groupChats(rows, ["top", "kept"], "2026-03-10").map((g) => [g.name, g.rows.map((r) => r.id)])).toEqual([
      ["Pinned", ["top", "kept"]],
      ["Today", ["now"]],
      ["Last 7 days", ["week"]],
      ["Older", ["edge"]],
      ["Archived", ["away"]],
    ]);
  });

  it("keeps a pinned chat in the list when it is archived, and remembers the pin", async () => {
    await show([summary("a", "Trip"), summary("b", "Budget", { updated: 1_600_000_000_000 })]);
    fireEvent.click(screen.getByRole("button", { name: "More for Budget" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: /^Pin/ }));
    expect(names().slice(0, 1)).toEqual(["Budget"]);
    expect(JSON.parse(localStorage.getItem("kasten.chat.pins")!)).toEqual(["b"]);
    act(() => useChat.setState((s) => ({ saved: { ...s.saved, b: { ...s.saved["b"]!, archived: true } } })));
    expect(names()[0]).toBe("Budget");
    expect(screen.queryByText(/^Archived/)).toBeNull();
  });
});

describe("finding what was said", () => {
  it("asks for the kept chats once the typing stops, and shows the line under the name", async () => {
    await show([summary("a", "Trip"), summary("b", "Budget")]);
    const asked = vi.spyOn(chat, "searchChats");
    chat.said["lisbon"] = [{ id: "a", snippet: "Where do we stay in Lisbon?" }];
    fireEvent.change(search(), { target: { value: "lis" } });
    fireEvent.change(search(), { target: { value: "lisbon" } });
    await screen.findByText("Where do we stay in Lisbon?");
    expect(names()).toEqual(["Trip"]);
    expect(asked.mock.calls).toEqual([["lisbon"]]);
  });

  it("drops an answer to words that have changed since", async () => {
    await show([summary("a", "Trip"), summary("b", "Budget")]);
    let late: (hits: { id: string; snippet: string }[]) => void = () => {};
    const asked = vi.spyOn(chat, "searchChats").mockImplementation((query) => (query === "old" ? new Promise((done) => (late = done)) : Promise.resolve([])));
    fireEvent.change(search(), { target: { value: "old" } });
    await waitFor(() => expect(asked).toHaveBeenCalledWith("old"));
    fireEvent.change(search(), { target: { value: "new" } });
    await act(async () => late([{ id: "a", snippet: "old and new" }]));
    expect(screen.queryByText("old and new")).toBeNull();
  });

  it("moves with the arrows and opens with Enter from the field", async () => {
    const done = vi.fn();
    await show([summary("a", "Plan one", { updated: 1_700_000_000_002 }), summary("b", "Plan two")], done);
    fireEvent.change(search(), { target: { value: "plan" } });
    fireEvent.keyDown(search(), { key: "ArrowDown" });
    fireEvent.keyDown(search(), { key: "Enter" });
    await waitFor(() => expect(store().active).toBe("b"));
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("a kept chat that is not open", () => {
  it("is renamed in its place, brought into the window first", async () => {
    await show([summary("a", "Trip")]);
    fireEvent.click(screen.getByRole("button", { name: "More for Trip" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Rename" }));
    const field = screen.getByRole("textbox", { name: "Chat name" });
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Lisbon" } });
    await act(async () => void fireEvent.submit(field.closest("form")!));
    await waitFor(() => expect(store().threads["a"]?.title).toBe("Lisbon"));
    expect(names()).toContain("Lisbon");
  });

  it("goes to Archived with Del on its row", async () => {
    await show([summary("a", "Trip")]);
    const grid = screen.getByRole("grid", { name: "Chats" });
    act(() => grid.focus());
    fireEvent.keyDown(grid, { key: "End" });
    await act(async () => void fireEvent.keyDown(grid, { key: "Delete" }));
    await waitFor(() => expect(chat.archives).toEqual(["a"]));
    expect(within(document.querySelector("details.kasten-chat-archived") as HTMLElement).getByText("Trip")).toBeTruthy();
  });
});
