// The empty chat with no AI set up: what is on this computer is offered with one
// button each, and the plain way on is there when nothing is found.

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../actions", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../actions")>()),
  openProviders: vi.fn(),
  openChatGptSignIn: vi.fn(),
}));

import { MemoryVault } from "../../workspace/preview/memory-vault";
import { useWorkspace } from "../../workspace/store";
import { openChatGptSignIn, openProviders } from "../actions";
import { useChat } from "../store";
import { resetChat, scriptedChat, type Scripted } from "../test-kit";
import type { FoundHere } from "../types";
import { Conversation } from "./Conversation";
import { freeName } from "./FoundHere";

const OLLAMA: FoundHere = { id: "ollama", label: "Ollama", use: "provider", baseUrl: "http://localhost:11434/v1", models: ["llama3.2", "qwen3"] };
const AGENT: FoundHere = { id: "claude-code", label: "Claude Code", use: "agent", provider: "Claude Code (CLI)" };

let chat: Scripted;

async function show(here: FoundHere[]) {
  chat = scriptedChat([]);
  chat.here = here;
  resetChat(chat);
  await useWorkspace.getState().connect({ client: new MemoryVault({}) });
  await useChat.getState().loadProviders();
  const id = useChat.getState().start({ open: true });
  await act(async () => void render(<Conversation id={id} variant="dock" page={null} />));
  return id;
}

beforeEach(() => localStorage.clear());
afterEach(cleanup);

describe("an empty chat with no AI", () => {
  it("uses a server that is running: it is set up, chosen, and the message box is ready", async () => {
    const id = await show([OLLAMA]);
    expect(screen.getByText("Running, 2 models")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Ollama" })));
    expect(useChat.getState().providers).toEqual([expect.objectContaining({ name: "Ollama", kind: "openai", baseUrl: "http://localhost:11434/v1", model: "llama3.2" })]);
    expect(useChat.getState().threads[id]).toMatchObject({ provider: "Ollama" });
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("textbox", { name: "Message" })));
  });

  it("chooses a coding agent that is installed", async () => {
    const id = await show([AGENT]);
    chat.providers = async () => [{ name: "Claude Code (CLI)", kind: "cli", baseUrl: "", model: "", hasKey: true, confirmed: true }];
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Claude Code" })));
    expect(useChat.getState().threads[id]).toMatchObject({ provider: "Claude Code (CLI)" });
  });

  it("opens the ChatGPT sign-in for Codex", async () => {
    await show([{ id: "codex", label: "Codex", use: "chatgpt" }]);
    fireEvent.click(screen.getByRole("button", { name: "Use ChatGPT" }));
    expect(openChatGptSignIn).toHaveBeenCalled();
  });

  it("says how to get a model for a server that has none, and looks again", async () => {
    await show([{ ...OLLAMA, models: [] }]);
    const found = screen.getByRole("region", { name: "Found on this computer" });
    expect(found.textContent).toContain("Running, no model yet");
    expect(found.textContent).toContain("ollama pull <name>");
    expect(within(found).queryByRole("button", { name: "Use Ollama" })).toBeNull();
    chat.here = [OLLAMA];
    await act(async () => fireEvent.click(within(found).getByRole("button", { name: "Look again" })));
    expect(screen.getByRole("button", { name: "Use Ollama" })).toBeTruthy();
  });

  it("says why it could not be set up", async () => {
    await show([OLLAMA]);
    chat.saveProvider = async () => {
      throw new Error("The settings file cannot be written");
    };
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Use Ollama" })));
    expect(screen.getByRole("alert").textContent).toBe("The settings file cannot be written");
  });

  it("has the one way on when nothing is found", async () => {
    await show([]);
    expect(screen.queryByRole("region", { name: "Found on this computer" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Set up AI" }));
    expect(openProviders).toHaveBeenCalled();
  });

  it("takes a name that is free", () => {
    expect(freeName("Ollama", [])).toBe("Ollama");
    expect(freeName("Ollama", ["Ollama", "Ollama 2"])).toBe("Ollama 3");
  });
});
