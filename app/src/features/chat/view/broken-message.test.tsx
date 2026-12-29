// A message that cannot be drawn shows as its own words, and the rest of the
// chat stays: a formula nested too deep to read, a step the window does not
// know, and a flood of brackets that used to hold the window still.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { newId, type Answer, type Message } from "../thread";
import type { ChatEvent, ToolCall } from "../types";
import { Conversation } from "./Conversation";

let chat: Scripted;
const quiet: { mockRestore(): void }[] = [];

const question = (text: string): Message => ({ id: newId("m"), role: "user", text, context: [] });
const answer = (text: string): Answer => ({ id: newId("m"), role: "assistant", turn: newId("turn"), provider: "Claude", model: "model-small", parts: [{ kind: "text", text }], status: "done", error: null, pinned: null });

async function show(messages: Message[]) {
  await useWorkspace.getState().connect({ client: new MemoryVault({}) });
  await useChat.getState().loadProviders();
  const id = useChat.getState().start({ open: true });
  useChat.setState((s) => ({ threads: { ...s.threads, [id]: { ...s.threads[id]!, messages } } }));
  render(<Conversation id={id} variant="full" page={null} />);
  return id;
}

const log = () => screen.getByRole("log", { name: "Messages" });

beforeEach(() => {
  localStorage.clear();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  // React writes every caught error to the console.
  quiet.push(vi.spyOn(console, "error").mockImplementation(() => {}));
});
afterEach(() => {
  cleanup();
  for (const spy of quiet.splice(0)) spy.mockRestore();
});

describe("a message that cannot be drawn", () => {
  it("shows a formula nested too deep as it is written, and every other message", async () => {
    const deep = "{".repeat(3000) + "x" + "}".repeat(3000);
    await show([question("First"), answer(`Look: $${deep}$ and **on**`), question("Second"), answer("All good here")]);
    // KaTeX loads with the first formula.
    await waitFor(() => expect(log().querySelector(".kasten-md-math.is-error")).toBeTruthy(), { timeout: 10_000 });
    expect(log().querySelector(".kasten-md-math")!.textContent).toBe(deep);
    // The words round it are drawn as ever, and so is the rest.
    expect(within(log()).getByText("on").tagName).toBe("STRONG");
    expect(within(log()).getByText("All good here")).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeTruthy();
  });

  it("shows the words of a message it cannot draw, and goes on with the next piece", async () => {
    const id = await show([]);
    const box = screen.getByRole("textbox", { name: "Message" });
    fireEvent.change(box, { target: { value: "Tidy my notes" } });
    await act(async () => fireEvent.keyDown(box, { key: "Enter" }));
    const emit = (event: Partial<ChatEvent> & Pick<ChatEvent, "kind">) => act(() => chat.emit({ chat: id, turn: "turn-1", ...event }));
    emit({ kind: "text", text: "I looked at **two** pages." });
    // A step that lacks its name: nothing the app sends today, but it must not take the chat with it.
    emit({ kind: "tool", tool: { id: "call-1" } as unknown as ToolCall });
    expect(within(log()).getByText("Tidy my notes")).toBeTruthy();
    const broken = within(log()).getByRole("group", { name: "A message that could not be drawn" });
    expect(broken.textContent).toContain("I looked at **two** pages.");
    expect(within(broken).getByRole("button", { name: "Try again" })).toBeTruthy();
    // The turn goes on underneath: its end is taken in, and the box is free again.
    emit({ kind: "done" });
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
    expect(screen.getByRole("textbox", { name: "Message" })).toBeTruthy();
  });

  it("draws a flood of brackets without holding the window", async () => {
    // At this size a search from every bracket to the end would take minutes.
    await show([question("Go"), answer("[".repeat(300_000)), question("Next"), answer("Still here")]);
    expect(within(log()).getByText("Still here")).toBeTruthy();
  }, 15_000);
});
