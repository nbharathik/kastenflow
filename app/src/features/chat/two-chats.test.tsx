// The window's two chats at once: the round button opens the mini chat only, the button at the top right the main chat only. Each has a
// conversation of its own, and the one used last is where a page's questions and the chat's key go.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useShell } from "../../lib/store";
import { AppShell } from "../../shell/AppShell";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { askAboutPage } from "./ask-page";
import { chatShortcut } from "./focus";
import { openChat } from "./frame";
import { useFront, type ChatForm } from "./front";
import { reloadPanelPrefs, usePanelPrefs } from "./panel-prefs";
import { useChat } from "./store";
import { shownIn } from "./store-shown";
import "./MainChat";
import "./MiniChat";
import { chatButton, resetChat, scriptedChat } from "./test-kit";
import { useUnread } from "./unread";

const SEED = {
  "library/plan.md": "---\ntitle: Plan\n---\nThe plan.\n",
  "library/notes.md": "---\ntitle: Notes\n---\nSome notes.\n",
};

const width = (px: number) => {
  Object.defineProperty(window, "innerWidth", { value: px, configurable: true, writable: true });
  window.dispatchEvent(new Event("resize"));
};

beforeEach(async () => {
  localStorage.clear();
  reloadPanelPrefs();
  width(1400);
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], stack: [], stackOpen: false });
  useShell.setState({ chatOpen: false, miniOpen: false });
  useUnread.setState({ unseen: {}, viewing: {}, working: 0 });
  resetChat(scriptedChat());
  render(<AppShell connect={async () => ({ client: new MemoryVault(SEED) })} />);
  await screen.findByRole("navigation", { name: "Sidebar" });
  await act(async () => useWorkspace.getState().openPath("library/plan.md"));
});
afterEach(() => {
  cleanup();
  width(1024);
});

const NAME: Record<ChatForm, string> = { popup: "Mini chat", side: "Main chat" };
const dock = (form: ChatForm) => screen.queryByRole("complementary", { name: NAME[form] });
const has = (form: ChatForm) => shownIn(useChat.getState(), form);
const message = (form: ChatForm) => within(dock(form)!).getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
const press = (at: HTMLElement | null, name: string) => act(async () => fireEvent.click(within(at!).getByRole("button", { name })));

/** Opens one with its own button, with the cursor in its box. */
async function open(form: ChatForm) {
  await act(async () => fireEvent.click(await screen.findByRole("button", form === "popup" ? { name: chatButton } : { name: "Main chat" }, { timeout: 20_000 })));
  await screen.findByRole("complementary", { name: NAME[form] }, { timeout: 20_000 });
  await waitFor(() => expect(document.activeElement).toBe(message(form)));
}

/** Writes in one and sends it. */
async function say(form: ChatForm, words: string) {
  act(() => message(form).focus());
  fireEvent.change(message(form), { target: { value: words } });
  await act(async () => fireEvent.keyDown(message(form), { key: "Enter" }));
}

describe("the two buttons", () => {
  it("each open and close their own chat, and both can be open, with a conversation each", async () => {
    await open("popup");
    expect(dock("side")).toBeNull();
    await say("popup", "For the small one");
    await open("side");
    expect(dock("popup")).toBeTruthy();
    await say("side", "For the large one");
    expect(within(dock("popup")!).getByText("For the small one", { selector: ".kasten-chat-title" })).toBeTruthy();
    expect(within(dock("side")!).getByText("For the large one", { selector: ".kasten-chat-title" })).toBeTruthy();
    expect(has("popup")).not.toBe(has("side"));

    const main = screen.getByRole("button", { name: "Main chat" });
    expect(main.getAttribute("aria-pressed")).toBe("true");
    await act(async () => fireEvent.click(main));
    expect(dock("side")).toBeNull();
    expect(dock("popup")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Fold the chat", expanded: true })));
    await waitFor(() => expect(dock("popup")).toBeNull());
    expect(useShell.getState()).toMatchObject({ miniOpen: false, chatOpen: false });
  });

  it("the key goes to the chat used last, and folds only that one", async () => {
    await open("popup");
    await open("side");
    act(() => message("popup").focus());
    expect(useFront.getState().front).toBe("popup");
    await act(async () => chatShortcut());
    await waitFor(() => expect(dock("popup")).toBeNull());
    expect(dock("side")).toBeTruthy();
    // The one that is left is in front now.
    expect(useFront.getState().front).toBe("side");
    await act(async () => chatShortcut());
    expect(document.activeElement).toBe(message("side"));
    await act(async () => chatShortcut());
    expect(dock("side")).toBeNull();
    // Both are folded: the key brings back the last one, also in a window opened later.
    expect(usePanelPrefs.getState().form).toBe("side");
    await act(async () => chatShortcut());
    expect(dock("side")).toBeTruthy();
    expect(dock("popup")).toBeNull();
  });

  it("folding one leaves the cursor in the other", async () => {
    await open("popup");
    await open("side");
    expect(document.activeElement).toBe(message("side"));
    act(() => useShell.getState().toggleMini(false));
    await waitFor(() => expect(dock("popup")).toBeNull());
    expect(document.activeElement).toBe(message("side"));
  });
});

describe("what a page asks", () => {
  it("goes to the chat used last, and leaves the other as it is", async () => {
    await open("popup");
    await say("popup", "Mine");
    const mine = has("popup");
    await open("side");
    const note = useWorkspace.getState().notes.find((n) => n.path === "library/notes.md")!;
    await act(async () => askAboutPage(note));
    expect(has("popup")).toBe(mine);
    await waitFor(() => expect(document.activeElement).toBe(message("side")));
    expect(useChat.getState().threads[has("side")!]!.context.map((chip) => chip.label)).toEqual(["Notes"]);
  });
});

describe("a conversation", () => {
  it("goes on at the side with its half-written words, and the mini chat begins anew", async () => {
    await open("popup");
    await say("popup", "The one that moves");
    fireEvent.change(message("popup"), { target: { value: "half a" } });
    const moving = has("popup");
    await press(dock("popup"), "Open at the side");
    await waitFor(() => expect(dock("popup")).toBeNull());
    expect(has("side")).toBe(moving);
    await waitFor(() => expect(document.activeElement).toBe(message("side")));
    expect(message("side").value).toBe("half a");

    await open("popup");
    expect(has("popup")).not.toBe(moving);
    expect(has("side")).toBe(moving);
    expect(message("popup").value).toBe("");
  });

  it("goes back into the mini chat from the main chat's menu", async () => {
    await open("side");
    await say("side", "Smaller, please");
    const moving = has("side");
    await press(dock("side"), "Chat options");
    await act(async () => fireEvent.click(screen.getByRole("menuitem", { name: "Open as the mini chat" })));
    await waitFor(() => expect(dock("popup")).toBeTruthy());
    expect(dock("side")).toBeNull();
    expect(has("popup")).toBe(moving);
  });

  it("is never in both: picked in one while the other has it open, the cursor goes there", async () => {
    await open("side");
    await say("side", "Only once");
    const there = has("side");
    await open("popup");
    await say("popup", "Another one");
    const here = has("popup");
    await act(async () => fireEvent.click(dock("popup")!.querySelector(".kasten-chat-name")!));
    const list = await screen.findByRole("dialog", { name: "Chats" });
    await act(async () => fireEvent.click(await within(list).findByText("Only once")));
    await waitFor(() => expect(document.activeElement).toBe(message("side")));
    expect([has("popup"), has("side")]).toEqual([here, there]);
    expect(useFront.getState().front).toBe("side");
  });

  it("picked while the chat that has it is folded, the two chats change theirs and none is lost", async () => {
    await open("side");
    await say("side", "From the large one");
    const first = has("side");
    act(() => useShell.getState().toggleChat(false));
    await open("popup");
    await say("popup", "From the small one");
    const second = has("popup");
    act(() => useChat.getState().open(first!));
    expect([has("popup"), has("side")]).toEqual([first, second]);
    expect(useShell.getState()).toMatchObject({ miniOpen: true, chatOpen: false });
  });

  it("that is deleted leaves the other chat's alone, and a new one takes its place", async () => {
    await open("popup");
    await say("popup", "To go");
    const gone = has("popup")!;
    await open("side");
    await say("side", "To stay");
    const stays = has("side");
    await act(async () => useChat.getState().discard(gone));
    await waitFor(() => expect(has("popup")).not.toBeNull());
    expect(has("popup")).not.toBe(gone);
    expect(has("side")).toBe(stays);
  });
});

describe("a window without room for a column", () => {
  it("shows one chat at a time, and keeps both conversations", async () => {
    width(960);
    await open("popup");
    await say("popup", "Small");
    const small = has("popup");
    await open("side");
    await waitFor(() => expect(dock("popup")).toBeNull());
    expect(dock("side")!.dataset.over).toBeDefined();
    act(() => openChat({ form: "popup" }));
    await waitFor(() => expect(dock("side")).toBeNull());
    expect(has("popup")).toBe(small);
  });
});

describe("the Chat view", () => {
  it("shows the conversation of the chat used last, and both chats make way", async () => {
    await open("popup");
    await open("side");
    await say("side", "In full");
    const shown = has("side");
    await press(dock("side"), "Open in the Chat view");
    await waitFor(() => expect(dock("side")).toBeNull());
    await waitFor(() => expect(dock("popup")).toBeNull());
    expect(useChat.getState().active).toBe(shown);
    const view = await waitFor(() => {
      const box = document.querySelector<HTMLTextAreaElement>('.kasten-chat-view textarea[aria-label="Message"]');
      expect(box).toBeTruthy();
      return box!;
    });
    // The chat's own ways in lead to the view's box: no second chat opens over it.
    act(() => (document.activeElement as HTMLElement | null)?.blur());
    act(() => openChat({ form: "side" }));
    await waitFor(() => expect(document.activeElement).toBe(view));
    expect(useShell.getState()).toMatchObject({ miniOpen: false, chatOpen: false });
  });
});

describe("what the buttons say", () => {
  const mark = (name: "round" | "top") => (name === "round" ? screen.getByRole("button", { name: chatButton }) : screen.getByRole("button", { name: "Main chat" })).getAttribute("aria-description");

  it("each answer is on one of them: the mini chat's on the round one, every other on the one at the top", async () => {
    await open("popup");
    const mini = has("popup")!;
    act(() => useShell.getState().toggleMini(false));
    await waitFor(() => expect(dock("popup")).toBeNull());
    act(() => useUnread.getState().note(mini, "done"));
    expect([mark("round"), mark("top")]).toEqual(["A chat finished or needs you", null]);
    act(() => useUnread.getState().note("another", "needs"));
    expect([mark("round"), mark("top")]).toEqual(["A chat finished or needs you", "A chat finished or needs you"]);
    // Without the round button, the one at the top speaks for all.
    act(() => usePanelPrefs.getState().set({ button: false }));
    expect(mark("top")).toBe("2 chats finished or need you");
  });
});
