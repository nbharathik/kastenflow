import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../lib/store";
import { AppShell } from "../../shell/AppShell";
import { useOcclusion } from "../browser/occlusion";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { activeTab, initialLayout } from "../workspace/tabs";
import { DOCK_WIDTH, WIDTH_KEY } from "./dock";
import { chatShortcut } from "./focus";
import { activePath } from "./open-pages";
import { askAboutPage } from "./ask-page";
import { reloadPanelPrefs, usePanelPrefs } from "./panel-prefs";
import { openAiPanel, usePanels } from "./panels/state";
import { useChat } from "./store";
// The shell loads the chats on first use; here they are loaded before the clock of a test runs.
import "./MainChat";
import "./MiniChat";
import { chatButton, resetChat, scriptedChat } from "./test-kit";

const SEED = {
  "library/plan.md": "---\ntitle: Plan\n---\nThe plan.\n",
  "library/notes.md": "---\ntitle: Notes\n---\nSome notes.\n",
  "library/ideas.md": "---\ntitle: Ideas\n---\nSome ideas.\n",
};

const width = (px: number) => {
  Object.defineProperty(window, "innerWidth", { value: px, configurable: true, writable: true });
  window.dispatchEvent(new Event("resize"));
};

function reset() {
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  useShell.setState({ chatOpen: false, miniOpen: false });
}

/** The main chat's width as its style says it. */
function px(dock: HTMLElement): string {
  return dock.style.getPropertyValue("--chat-dock-width") || /--chat-dock-width:\s*([\d.]+px)/.exec(dock.getAttribute("style") ?? "")?.[1] || "";
}

beforeEach(() => {
  localStorage.clear();
  reloadPanelPrefs();
  width(1400);
  reset();
});
afterEach(() => {
  cleanup();
  width(1024);
});

/** Opens the shell with Plan in the first pane and Notes in a split to its right, Notes in focus. */
async function openTwoPages() {
  resetChat(scriptedChat());
  render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => useWorkspace.getState().openPath("library/plan.md"));
  await act(async () => useWorkspace.getState().openPath("library/notes.md", "split"));
}

async function openMini() {
  await act(async () => fireEvent.click(await screen.findByRole("button", { name: chatButton }, { timeout: 20_000 })));
  const dock = await screen.findByRole("complementary", { name: "Mini chat" }, { timeout: 20_000 });
  const context = await within(dock).findByRole("group", { name: "Context" });
  return { dock, context };
}

async function openMain() {
  await act(async () => fireEvent.click(await screen.findByRole("button", { name: "Main chat" })));
  const dock = await screen.findByRole("complementary", { name: "Main chat" }, { timeout: 20_000 });
  await within(dock).findByRole("group", { name: "Context" });
  return dock;
}

/** Puts the pane showing `path` in focus, as clicking in it does. */
async function focusPage(path: string) {
  const { layout } = useWorkspace.getState();
  const pane = layout.panes.find((p) => activeTab(p).place.path === path)!;
  await act(async () => useWorkspace.getState().focusPane(pane.id));
}

const chips = (context: HTMLElement) => [...context.querySelectorAll(".kasten-chat-chip-label")].map((c) => c.textContent);

describe("a chat's page", () => {
  it("knows the page in the focused pane's active tab, not a peek or the side stack", async () => {
    await openTwoPages();
    expect(activePath()).toBe("library/notes.md");
    await focusPage("library/plan.md");
    expect(activePath()).toBe("library/plan.md");
    await act(async () => useWorkspace.getState().openInStack("library/ideas.md"));
    expect(activePath()).toBe("library/plan.md");
    await act(async () => useWorkspace.getState().go({ view: "trash" }, "here"));
    expect(activePath()).toBeNull();
  });

  it("starts a chat with the page in front alone, and sends just that", async () => {
    const chat = scriptedChat();
    resetChat(chat);
    render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
    await screen.findByRole("navigation", { name: "Sidebar" });
    await act(async () => useWorkspace.getState().openPath("library/plan.md"));
    await act(async () => useWorkspace.getState().openPath("library/notes.md", "split"));
    const { dock, context } = await openMini();
    await expect.poll(() => chips(context)).toEqual(["Notes"]);
    const box = within(dock).getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "How does this fit?" } });
    await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
    // Only the page, and not the follow marker: that stays in the window.
    expect(chat.requests[0]!.context).toEqual([{ kind: "note", label: "Notes", ref: ["library/notes.md"] }]);
    await act(async () => fireEvent.click(within(dock).getByRole("button", { name: "Fold the chat" })));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Mini chat" })).toBeNull());
  });
});

describe("following the active page", () => {
  it("swaps the page chip when the page in front changes, and keeps pinned and added chips", async () => {
    await openTwoPages();
    const { context } = await openMini();
    await expect.poll(() => chips(context)).toEqual(["Notes"]);

    await focusPage("library/plan.md");
    await expect.poll(() => chips(context)).toEqual(["Plan"]);

    // Pin it: it stays while the page changes.
    await act(async () => fireEvent.click(within(context).getByRole("button", { name: "Pin Plan" })));
    expect(within(context).getByRole("button", { name: "Unpin Plan" }).getAttribute("aria-pressed")).toBe("true");
    await focusPage("library/notes.md");
    await expect.poll(() => chips(context)).toEqual(["Notes", "Plan"]);

    // A chip added from the menu stays too, and has nothing to pin.
    fireEvent.click(screen.getByRole("button", { name: "Add context" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Every open page/ }));
    await expect.poll(() => chips(context)).toEqual(["Notes", "Plan", "2 open pages"]);
    expect(within(context).queryByRole("button", { name: /Pin 2 open pages/ })).toBeNull();
    // Plan is pinned already, so the page in front adds nothing of its own.
    await focusPage("library/plan.md");
    await expect.poll(() => chips(context)).toEqual(["Plan", "2 open pages"]);
    expect(within(context).getByRole("button", { name: "Unpin Plan" })).toBeTruthy();
  });

  it("stays on the page it names once Follow the page in front is off, and follows again when turned on", async () => {
    await openTwoPages();
    const { dock, context } = await openMini();
    await expect.poll(() => chips(context)).toEqual(["Notes"]);
    // The choice is at the foot of the "+" menu, not among the chips.
    const follow = () => within(dock).getByRole("menuitemcheckbox", { name: "Follow the page in front" });
    fireEvent.click(within(dock).getByRole("button", { name: "Add context" }));
    expect(follow().getAttribute("aria-checked")).toBe("true");
    await act(async () => fireEvent.click(follow()));
    expect(follow().getAttribute("aria-checked")).toBe("false");
    await focusPage("library/plan.md");
    await act(async () => new Promise((done) => setTimeout(done, 30)));
    expect(chips(context)).toEqual(["Notes"]);
    await act(async () => fireEvent.click(follow()));
    await expect.poll(() => chips(context)).toEqual(["Plan"]);
  });

  it("leaves a removed page chip out until the page in front changes", async () => {
    await openTwoPages();
    const { context } = await openMini();
    await expect.poll(() => chips(context)).toEqual(["Notes"]);
    await act(async () => fireEvent.click(within(context).getByRole("button", { name: "Remove Notes" })));
    expect(chips(context)).toEqual([]);
    // Saving the page changes the notes list, not the page in front.
    await act(async () => useWorkspace.setState((s) => ({ notes: [...s.notes] })));
    await act(async () => new Promise((done) => setTimeout(done, 30)));
    expect(chips(context)).toEqual([]);
    await focusPage("library/plan.md");
    await expect.poll(() => chips(context)).toEqual(["Plan"]);
  });

  it("lists the pages of an 'open pages' chip so what will be sent is in view", async () => {
    await openTwoPages();
    const { context } = await openMini();
    fireEvent.click(screen.getByRole("button", { name: "Add context" }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Every open page/ }));
    await expect.poll(() => chips(context)).toContain("2 open pages");
    expect(screen.queryByRole("list", { name: "What 2 open pages holds" })).toBeNull();
    fireEvent.click(within(context).getByRole("button", { name: "What 2 open pages holds" }));
    const list = screen.getByRole("list", { name: "What 2 open pages holds" });
    expect(within(list).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Notes", "Plan"]);
    fireEvent.click(within(context).getByRole("button", { name: "What 2 open pages holds" }));
    expect(screen.queryByRole("list", { name: "What 2 open pages holds" })).toBeNull();
    // Asking about one page alone does not follow the page in front.
    const id = useChat.getState().active!;
    expect(useChat.getState().threads[id]!.context.find((c) => c.kind === "cards")!.ref).toEqual(["library/notes.md", "library/plan.md"]);
  });
});

describe("the main chat's width", () => {
  it("is set from the keyboard, in steps, within 320 and 720, and remembered", async () => {
    await openTwoPages();
    const dock = await openMain();
    const handle = within(dock).getByRole("separator", { name: "Resize the chat" });
    expect(handle.getAttribute("aria-valuenow")).toBe("420");
    expect(handle.getAttribute("aria-valuemin")).toBe("320");
    expect(handle.getAttribute("aria-valuemax")).toBe("720");
    expect(px(dock)).toBe("420px");

    // The handle is on the left edge: the left arrow widens it.
    await act(async () => fireEvent.keyDown(handle, { key: "ArrowLeft" }));
    expect(handle.getAttribute("aria-valuenow")).toBe("436");
    await act(async () => fireEvent.keyDown(handle, { key: "ArrowLeft", shiftKey: true }));
    expect(handle.getAttribute("aria-valuenow")).toBe("500");
    await act(async () => fireEvent.keyDown(handle, { key: "ArrowRight" }));
    expect(handle.getAttribute("aria-valuenow")).toBe("484");
    expect(px(dock)).toBe("484px");
    expect(localStorage.getItem(WIDTH_KEY)).toBe("484");

    await act(async () => fireEvent.keyDown(handle, { key: "End" }));
    expect(handle.getAttribute("aria-valuenow")).toBe(String(DOCK_WIDTH.max));
    await act(async () => fireEvent.keyDown(handle, { key: "Home" }));
    expect(handle.getAttribute("aria-valuenow")).toBe(String(DOCK_WIDTH.min));
    await act(async () => fireEvent.doubleClick(handle));
    expect(handle.getAttribute("aria-valuenow")).toBe("420");
    expect(localStorage.getItem(WIDTH_KEY)).toBe("420");
  });

  it("is the same after it is closed and opened, and after a restart", async () => {
    await openTwoPages();
    let dock = await openMain();
    await act(async () => fireEvent.keyDown(within(dock).getByRole("separator", { name: "Resize the chat" }), { key: "ArrowLeft", shiftKey: true }));
    expect(px(dock)).toBe("484px");
    await act(async () => fireEvent.click(within(dock).getByRole("button", { name: "Close the chat" })));
    dock = await openMain();
    expect(px(dock)).toBe("484px");
    cleanup();
    reset();
    // A new window reads it from storage.
    await openTwoPages();
    dock = await openMain();
    expect(px(dock)).toBe("484px");
  });

  it("never passes what the window leaves the panes", async () => {
    width(1100);
    await openTwoPages();
    const dock = await openMain();
    const handle = within(dock).getByRole("separator", { name: "Resize the chat" });
    expect(handle.getAttribute("aria-valuemax")).toBe("620");
    await act(async () => fireEvent.keyDown(handle, { key: "End" }));
    expect(handle.getAttribute("aria-valuenow")).toBe("620");
    expect(dock.dataset.over).toBeUndefined();
  });

  it("has the whole of it over the page where the window has no room for a column, and Esc puts the chat away", async () => {
    width(960);
    await openTwoPages();
    const dock = await openMain();
    expect(dock.dataset.over).toBeDefined();
    expect(px(dock)).toBe("420px");
    // A native web view is told what is covered, not that all is.
    expect(Object.values(useOcclusion.getState().holds)).not.toContain("all");
    // Nothing of it is under the round button, which would stand on its Send.
    expect(screen.queryByRole("button", { name: chatButton })).toBeNull();
    await act(async () => width(1400));
    expect(dock.dataset.over).toBeUndefined();
    expect(screen.getByRole("button", { name: chatButton })).toBeTruthy();
    // At the side it stays open, whatever Esc is pressed for in it.
    const box = within(dock).getByRole("textbox", { name: "Message" });
    await act(async () => fireEvent.keyDown(box, { key: "Escape" }));
    expect(useShell.getState().chatOpen).toBe(true);
    await act(async () => width(960));
    await act(async () => fireEvent.keyDown(box, { key: "Escape" }));
    expect(useShell.getState().chatOpen).toBe(false);
  });
});

describe("the mini chat", () => {
  it("stands over the page, folds and comes back with the same chat and the words half written", async () => {
    await openTwoPages();
    const { dock } = await openMini();
    expect(dock.dataset.corner).toBe("br");
    // A native web view is told what is covered, not that all is.
    expect(Object.values(useOcclusion.getState().holds)).not.toContain("all");
    const id = useChat.getState().active;
    fireEvent.change(within(dock).getByRole("textbox", { name: "Message" }), { target: { value: "half a" } });
    await act(async () => fireEvent.keyDown(within(dock).getByRole("textbox", { name: "Message" }), { key: "Escape" }));
    expect(useShell.getState().miniOpen).toBe(false);
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Mini chat" })).toBeNull());
    const again = await openMini();
    expect(useChat.getState().active).toBe(id);
    expect((within(again.dock).getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement).value).toBe("half a");
  });

  it("keeps the keyboard when a page is asked about while the chat is open", async () => {
    await openTwoPages();
    const { dock } = await openMini();
    const before = within(dock).getByRole("textbox", { name: "Message" });
    const note = useWorkspace.getState().notes.find((n) => n.path === "library/plan.md")!;
    await act(async () => askAboutPage(note));
    // The new chat has a box of its own.
    await waitFor(() => expect(document.activeElement).toBe(within(dock).getByRole("textbox", { name: "Message" })));
    expect(before.isConnected).toBe(false);
  });

  it("puts the cursor in the box of a new chat", async () => {
    await openTwoPages();
    const { dock } = await openMini();
    const id = useChat.getState().active!;
    await act(async () => void (await useChat.getState().send(id, "First")));
    const button = within(dock).getByRole("button", { name: "New chat" });
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(useChat.getState().active).not.toBe(id);
    await waitFor(() => expect(document.activeElement).toBe(within(dock).getByRole("textbox", { name: "Message" })));
  });

  it("is in the box of a chat opened from the list under the chat's name", async () => {
    await openTwoPages();
    const { dock } = await openMini();
    const first = useChat.getState().active!;
    await act(async () => void (await useChat.getState().send(first, "The first one")));
    act(() => void useChat.getState().start({ open: true }));
    const name = dock.querySelector<HTMLButtonElement>(".kasten-chat-name")!;
    name.focus();
    await act(async () => fireEvent.click(name));
    const list = await screen.findByRole("dialog", { name: "Chats" });
    await act(async () => fireEvent.click(await within(list).findByText("The first one")));
    expect(useChat.getState().active).toBe(first);
    await waitFor(() => expect(document.activeElement).toBe(within(dock).getByRole("textbox", { name: "Message" })));
  });

  it("stays open when it comes back after a page's AI panel was opened", async () => {
    await openTwoPages();
    await openMini();
    act(() => useShell.getState().toggleMini(false));
    await waitFor(() => expect(screen.queryByRole("complementary", { name: "Mini chat" })).toBeNull());
    act(() => void openAiPanel({ path: "library/plan.md" }));
    act(() => useShell.getState().toggleMini(true));
    await screen.findByRole("complementary", { name: "Mini chat" });
    expect(useShell.getState().miniOpen).toBe(true);
    // One opened while the chat is there still has the room.
    act(() => void openAiPanel({ path: "library/notes.md" }));
    expect(useShell.getState().miniOpen).toBe(false);
    act(() => usePanels.getState().clear());
  });

  it("leaves the round button out while a page's own AI panel is open", async () => {
    await openTwoPages();
    await screen.findByRole("button", { name: chatButton });
    act(() => void openAiPanel({ path: "library/plan.md" }));
    expect(screen.queryByRole("button", { name: chatButton })).toBeNull();
    act(() => usePanels.getState().clear());
    expect(screen.getByRole("button", { name: chatButton })).toBeTruthy();
  });

  it("leads the keyboard to setting up an AI when the list of them turns out empty", async () => {
    await openTwoPages();
    resetChat(scriptedChat([]));
    await act(async () => chatShortcut());
    const dock = await screen.findByRole("complementary", { name: "Mini chat" }, { timeout: 20_000 });
    const setUp = await within(dock).findByRole("button", { name: "Set up AI" });
    await waitFor(() => expect(document.activeElement).toBe(setUp));
  });

  it("is gone with its button when the button is turned off, and the chat's key opens the main chat", async () => {
    await openTwoPages();
    await openMini();
    await act(async () => usePanelPrefs.getState().set({ button: false }));
    expect(screen.queryByRole("button", { name: chatButton })).toBeNull();
    expect(useShell.getState().miniOpen).toBe(false);
    await act(async () => chatShortcut());
    const main = await screen.findByRole("complementary", { name: "Main chat" }, { timeout: 20_000 });
    // There is no mini chat to go on in.
    fireEvent.click(within(main).getByRole("button", { name: "Chat options" }));
    expect(screen.queryByRole("menuitem", { name: "Open as the mini chat" })).toBeNull();
  });
});
