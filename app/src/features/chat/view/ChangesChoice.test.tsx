// "Changes", in the model's panel: how writes reach the notes. Ask first is the
// default and is not announced; Apply directly and Auto are named in the model's
// button. The agent mode wins over the choice.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useAgentMode } from "../../agents/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { savedOf } from "../saved-thread";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { Conversation } from "./Conversation";
import { shortModel } from "./ModelPicker";

let chat: Scripted;

async function show(mode?: "review" | "autonomous") {
  const vault = new MemoryVault({});
  if (mode) await vault.setAgentPolicy({ mode, until: null, projects: {} });
  useAgentMode.setState({ view: null, box: "hour", error: null });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useAgentMode.getState().load();
  await useChat.getState().loadProviders();
  const id = useChat.getState().start({ id: "t1", open: true });
  render(<Conversation id={id} variant="full" page={null} />);
  return id;
}

const button = () => screen.getByRole("button", { name: /^(Model|Agent): / });
const openMenu = () => act(async () => fireEvent.click(button()));
const choices = () => within(screen.getByRole("radiogroup", { name: "Changes" })).getAllByRole("radio") as HTMLButtonElement[];
const choice = (name: string) => screen.getByRole("radio", { name }) as HTMLButtonElement;
const mode = () => document.querySelector(".kasten-chat-model-mode")?.textContent ?? null;


beforeEach(() => {
  localStorage.clear();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
});
afterEach(cleanup);

describe("how the chat's changes reach the notes", () => {
  it("offers four choices, with Ask first ticked and nothing announced", async () => {
    await show();
    expect(mode()).toBeNull();
    await openMenu();
    expect(choices().map((c) => [c.getAttribute("aria-label"), c.getAttribute("aria-checked")])).toEqual([["Ask first", "true"], ["Apply directly", "false"], ["Auto", "false"], ["Look only", "false"]]);
  });

  it("applies directly: the next question asks for writes at once, and the button says so", async () => {
    const id = await show();
    await openMenu();
    await act(async () => fireEvent.click(choice("Apply directly")));
    expect(useChat.getState().threads[id]!.direct).toBe(true);
    expect(mode()).toBe("Applies directly");
    expect(button().getAttribute("aria-label")).toBe("Model: Claude, model-small. Applies directly");
    await useChat.getState().send(id, "Tidy the page");
    expect(chat.requests.at(-1)?.writes).toBe("direct");
  });

  it("is Auto: changes still come staged (the window applies the small ones), and the button says Auto", async () => {
    const id = await show();
    await openMenu();
    await act(async () => fireEvent.click(choice("Auto")));
    expect(useChat.getState().threads[id]).toMatchObject({ auto: true, direct: false });
    expect(mode()).toBe("Auto");
    await useChat.getState().send(id, "Tidy the page");
    expect(chat.requests.at(-1)?.writes).toBeUndefined();
  });

  it("goes back to Ask first, and the choice is kept with the thread", async () => {
    const id = await show();
    act(() => useChat.getState().setWrites(id, "auto"));
    expect(savedOf(useChat.getState().threads[id]!)).toMatchObject({ auto: true, direct: false });
    act(() => useChat.getState().setWrites(id, "ask"));
    expect(savedOf(useChat.getState().threads[id]!)).toMatchObject({ auto: false, direct: false });
    expect(mode()).toBeNull();
  });

  it("gives way to Review everything: the choice cannot be changed and the panel says why", async () => {
    const id = await show("review");
    expect(mode()).toBe("Review everything");
    await openMenu();
    expect(choices().map((c) => c.disabled)).toEqual([true, true, true, false]);
    await act(async () => fireEvent.click(choice("Apply directly")));
    expect(useChat.getState().threads[id]!.direct).toBeFalsy();
    expect(screen.getByText(/Review everything is on, so changes wait/)).toBeTruthy();
  });

  it("and to Autonomous agents, named in the button", async () => {
    await show("autonomous");
    expect(mode()).toBe("Autonomous agents");
    await openMenu();
    expect(screen.getByText(/Autonomous agents are on, so changes are saved/)).toBeTruthy();
  });

  it("only looks: the next question says so, the choice is kept, and another choice ends it", async () => {
    const id = await show();
    act(() => useChat.getState().setWrites(id, "direct"));
    await openMenu();
    await act(async () => fireEvent.click(choice("Look only")));
    expect(mode()).toBe("Look only");
    expect(savedOf(useChat.getState().threads[id]!)).toMatchObject({ look: true, direct: false, auto: false });
    await useChat.getState().send(id, "What is on the page?");
    expect(chat.requests.at(-1)?.writes).toBe("look");
    act(() => useChat.getState().setWrites(id, "ask"));
    expect(mode()).toBeNull();
    expect(useChat.getState().threads[id]!.look).toBe(false);
  });

  it.each(["review", "autonomous"] as const)("only looks whatever the agent mode is (%s), and there is a way back", async (held) => {
    const id = await show(held);
    await openMenu();
    await act(async () => fireEvent.click(choice("Look only")));
    expect(useChat.getState().threads[id]!.look).toBe(true);
    expect(mode()).toBe("Look only");
    await act(async () => fireEvent.click(choice("Ask first")));
    expect(useChat.getState().threads[id]!.look).toBe(false);
  });

  it("offers a coding agent, which saves its changes in a session of its own, only Look only", async () => {
    resetChat(scriptedChat([CLAUDE, { name: "Claude Code (CLI)", kind: "cli", baseUrl: "", model: "", hasKey: true, confirmed: true }]));
    const id = await show();
    act(() => useChat.getState().setWrites(id, "direct"));
    act(() => useChat.getState().choose(id, "Claude Code (CLI)", null));
    expect(mode()).toBeNull();
    await openMenu();
    expect(choices().map((c) => [c.getAttribute("aria-label"), c.getAttribute("aria-checked")])).toEqual([["Can change notes", "true"], ["Look only", "false"]]);
    expect(screen.getByText(/In a session of its own, which History lists/)).toBeTruthy();
    await act(async () => fireEvent.click(choice("Look only")));
    expect(mode()).toBe("Look only");
    expect(useChat.getState().threads[id]!.look).toBe(true);
  });
});

describe("a model's short name", () => {
  it("leaves out the folder it is served from and the day it was made", () => {
    expect(shortModel("maker/model-large")).toBe("model-large");
    expect(shortModel("model-large-20250929")).toBe("model-large");
    expect(shortModel("model-4.1-2025-04-14")).toBe("model-4.1");
    expect(shortModel("model-latest")).toBe("model");
    expect(shortModel("model-small")).toBe("model-small");
  });
});
