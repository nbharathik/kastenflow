// An empty chat: useful starts for what is open, or how to set up an AI.

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../../lib/store";
import { useWorkspace } from "../../workspace/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { reloadPanelPrefs, usePanelPrefs } from "../panel-prefs";
import { dropReady, makeReady } from "../ready-action";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { Conversation } from "./Conversation";
import { NoProvider, Welcome } from "./Empty";

let chat: Scripted;
beforeEach(() => {
  localStorage.clear();
  reloadPanelPrefs();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
});
afterEach(cleanup);

const names = () => screen.getAllByRole("button").map((b) => b.textContent);

describe("the starts", () => {
  it("fit what the chat is about", () => {
    const { rerender } = render(<Welcome thread={{ id: "t", context: [{ kind: "note", label: "Plan", ref: ["plan.md"] }] }} onPick={() => {}} />);
    expect(names()).toEqual(["Summarise this page", "Tighten the writing", "Find related notes", "Make a block"]);
    rerender(<Welcome thread={{ id: "t", context: [{ kind: "board", label: "Trip", ref: ["trip.canvas"] }] }} onPick={() => {}} />);
    expect(names()).toContain("Find the themes");
    rerender(<Welcome thread={{ id: "t", context: [{ kind: "deck", label: "Talk", ref: ["talk.deck"] }] }} onPick={() => {}} />);
    expect(names()).toContain("Check the story");
    rerender(<Welcome thread={{ id: "t", context: [] }} onPick={() => {}} />);
    expect(names()).toContain("Look back on the week");
  });

  it("give way to the action that waits for the person's words", () => {
    makeReady("t", { title: "Make a smart page", words: "Make it.", ask: "What should it show?", from: [] });
    render(<Welcome thread={{ id: "t", context: [] }} onPick={() => {}} />);
    expect(screen.getByRole("heading", { name: "Make a smart page" })).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
    dropReady("t");
  });

  it("are sent at once, without what is in the box; one to finish goes in the box", async () => {
    await useWorkspace.getState().connect({ client: new MemoryVault({}) });
    await useChat.getState().loadProviders();
    const id = useChat.getState().start({ open: true });
    render(<Conversation id={id} variant="full" page={null} />);
    const box = screen.getByRole("textbox", { name: "Message" }) as HTMLTextAreaElement;
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Make a card" })));
    expect(box.value).toBe("Make a card about ");
    expect(chat.requests).toHaveLength(0);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Look back on the week" })));
    expect(chat.requests.map((r) => r.text)).toEqual(["What did I write about this week?"]);
    expect(box.value).toBe("Make a card about ");
  });
});

describe("without an AI", () => {
  it("says what stays on this computer, and hides the button, with the mini chat, with a way back", () => {
    const toast = vi.fn();
    useWorkspace.setState({ toast });
    useShell.setState({ miniOpen: true });
    render(<NoProvider thread="t1" problem={null} mini />);
    expect(screen.getByRole("button", { name: "Set up AI" })).toBeTruthy();
    expect(screen.getByText(/Your notes stay in your folder/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide the AI button" }));
    expect(usePanelPrefs.getState().button).toBe(false);
    expect(useShell.getState().miniOpen).toBe(false);
    expect(screen.queryByRole("button", { name: "Hide the AI button" })).toBeNull();
    act(() => toast.mock.calls[0]![1].run());
    expect(usePanelPrefs.getState().button).toBe(true);
    expect(useShell.getState().miniOpen).toBe(true);
  });

  it("offers to hide the button only in the chat that the button opens", () => {
    render(<NoProvider thread="t1" problem={null} />);
    expect(screen.queryByRole("button", { name: "Hide the AI button" })).toBeNull();
  });
});
