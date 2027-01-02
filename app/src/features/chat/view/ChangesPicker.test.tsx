// What happens to a chat's changes, as a button in the message box: Ask first
// to begin with, always named. The rule for all agents wins over the choice,
// and a new chat starts the way the last one was set.

import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useAgentPanel } from "../../agents/panel/state";
import { useAgentMode } from "../../agents/store";
import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { savedOf } from "../saved-thread";
import { useChat } from "../store";
import { CLAUDE, resetChat, scriptedChat, type Scripted } from "../test-kit";
import { Conversation } from "./Conversation";
import { shortModel } from "./ModelPicker";

const CODE = { name: "Claude Code (CLI)", kind: "cli", baseUrl: "", model: "", hasKey: true, confirmed: true } as const;

let chat: Scripted;

async function show(mode?: "review" | "autonomous", projects = {}) {
  const vault = new MemoryVault({});
  if (mode) await vault.setAgentPolicy({ mode, until: null, projects });
  else if (Object.keys(projects).length > 0) await vault.setAgentPolicy({ mode: "balanced", until: null, projects });
  useAgentMode.setState({ view: null, box: "hour", error: null });
  useWorkspace.setState({ toasts: [] });
  await useWorkspace.getState().connect({ client: vault });
  await useAgentMode.getState().load();
  await useChat.getState().loadProviders();
  const id = useChat.getState().start({ id: "t1", open: true });
  render(<Conversation id={id} variant="full" page={null} />);
  return id;
}

const button = () => screen.getByRole("button", { name: /^Changes: / });
const mode = () => button().textContent;
const openMenu = () => act(async () => fireEvent.click(button()));
const choices = () => within(screen.getByRole("radiogroup", { name: "Changes" })).getAllByRole("radio") as HTMLButtonElement[];
const choice = (name: string) => screen.getByRole("radio", { name }) as HTMLButtonElement;
const pick = async (name: string) => {
  await openMenu();
  await act(async () => fireEvent.click(choice(name)));
};

beforeEach(() => {
  localStorage.clear();
  chat = scriptedChat([CLAUDE]);
  resetChat(chat);
  useAgentPanel.setState({ open: false, client: null });
});
afterEach(cleanup);

describe("how the chat's changes reach the notes", () => {
  it("offers four choices, each with what it means, and names the one that holds", async () => {
    await show();
    expect(mode()).toBe("Ask first");
    await openMenu();
    expect(choices().map((c) => [c.getAttribute("aria-label"), c.getAttribute("aria-checked")])).toEqual([["Ask first", "true"], ["Balanced", "false"], ["Auto", "false"], ["Look only", "false"]]);
    expect(choices().every((c) => c.querySelector("small")?.textContent)).toBe(true);
  });

  it("is on Auto: the next question asks for writes at once", async () => {
    const id = await show();
    await pick("Auto");
    expect(screen.queryByRole("radiogroup", { name: "Changes" })).toBeNull();
    expect(useChat.getState().threads[id]).toMatchObject({ direct: true, auto: false });
    expect(mode()).toBe("Auto");
    await useChat.getState().send(id, "Tidy the page");
    expect(chat.requests.at(-1)?.writes).toBe("direct");
  });

  it("is on Balanced: changes still come staged, and the window applies the small ones", async () => {
    const id = await show();
    await pick("Balanced");
    expect(useChat.getState().threads[id]).toMatchObject({ auto: true, direct: false });
    expect(mode()).toBe("Balanced");
    await useChat.getState().send(id, "Tidy the page");
    expect(chat.requests.at(-1)?.writes).toBeUndefined();
  });

  it("goes back to Ask first, and the choice is kept with the thread", async () => {
    const id = await show();
    act(() => useChat.getState().setWrites(id, "auto"));
    expect(savedOf(useChat.getState().threads[id]!)).toMatchObject({ auto: true, direct: false });
    act(() => useChat.getState().setWrites(id, "ask"));
    expect(savedOf(useChat.getState().threads[id]!)).toMatchObject({ auto: false, direct: false });
    expect(mode()).toBe("Ask first");
  });

  it("starts a new chat as the last one was set, but never in one that only looks", async () => {
    await show();
    const fresh = () => {
      const id = useChat.getState().start({ open: false });
      return useChat.getState().threads[id]!;
    };
    expect(fresh().direct).toBeUndefined();
    await pick("Auto");
    expect(fresh()).toMatchObject({ direct: true, auto: false, look: false });
    await pick("Look only");
    expect(fresh()).toMatchObject({ direct: true, look: false });
    await pick("Ask first");
    expect(fresh().direct).toBeUndefined();
  });

  it("gives way to Ask first for all agents: the choice cannot be changed, and the menu says why", async () => {
    const id = await show("review");
    expect(mode()).toBe("Ask first");
    await openMenu();
    expect(choices().map((c) => c.disabled)).toEqual([true, true, true, false]);
    await act(async () => fireEvent.click(choice("Auto")));
    expect(useChat.getState().threads[id]!.direct).toBeFalsy();
    expect(screen.getByText(/Ask first is set for all agents, so every change waits/)).toBeTruthy();
  });

  it("says when it is a project that holds the changes", async () => {
    await show(undefined, { thesis: "review" });
    expect(mode()).toBe("Ask first");
    await openMenu();
    expect(screen.getByText(/One of your projects is on Ask first/)).toBeTruthy();
  });

  it("and to Auto for all agents, and leads to the settings for all of them", async () => {
    await show("autonomous");
    expect(mode()).toBe("Auto");
    await openMenu();
    expect(screen.getByText(/Auto is on for all agents, so changes are saved/)).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Agent settings…" })));
    expect(useAgentPanel.getState().open).toBe(true);
    expect(screen.queryByRole("radiogroup", { name: "Changes" })).toBeNull();
  });

  it("only looks: the next question says so, the choice is kept, and another choice ends it", async () => {
    const id = await show();
    act(() => useChat.getState().setWrites(id, "direct"));
    await pick("Look only");
    expect(mode()).toBe("Look only");
    expect(savedOf(useChat.getState().threads[id]!)).toMatchObject({ look: true, direct: false, auto: false });
    await useChat.getState().send(id, "What is on the page?");
    expect(chat.requests.at(-1)?.writes).toBe("look");
    act(() => useChat.getState().setWrites(id, "ask"));
    expect(mode()).toBe("Ask first");
    expect(useChat.getState().threads[id]!.look).toBe(false);
  });

  it.each(["review", "autonomous"] as const)("only looks whatever the rule for all agents is (%s), and there is a way back", async (held) => {
    const id = await show(held);
    await pick("Look only");
    expect(useChat.getState().threads[id]!.look).toBe(true);
    expect(mode()).toBe("Look only");
    await pick("Ask first");
    expect(useChat.getState().threads[id]!.look).toBe(false);
  });

  it("offers a coding agent, which follows the rule for all agents, that rule or Look only", async () => {
    resetChat(scriptedChat([CLAUDE, CODE]));
    const id = await show();
    act(() => useChat.getState().setWrites(id, "direct"));
    act(() => useChat.getState().choose(id, "Claude Code (CLI)", null));
    expect(mode()).toBe("Balanced");
    await openMenu();
    expect(choices().map((c) => [c.getAttribute("aria-label"), c.getAttribute("aria-checked")])).toEqual([["Same as all agents", "true"], ["Look only", "false"]]);
    expect(screen.getByText(/^Balanced: Small changes go in by themselves/)).toBeTruthy();
    await act(async () => fireEvent.click(choice("Look only")));
    expect(mode()).toBe("Look only");
    expect(useChat.getState().threads[id]!.look).toBe(true);
  });

  it("is not there without an AI to chat with", async () => {
    resetChat(scriptedChat([]));
    await show();
    expect(screen.queryByRole("button", { name: /^Changes: / })).toBeNull();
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
