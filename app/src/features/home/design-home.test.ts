// "Ask AI to design Home": the chat opens with what the AI has to know standing
// ready, and nothing is asked before the person sends it.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useShell } from "../../lib/store";
import { drafts } from "../chat/message-drafts";
import { useReadyActions } from "../chat/ready-action";
import { useChat } from "../chat/store";
import { resetChat, scriptedChat, type Scripted } from "../chat/test-kit";
import { useHiddenStore } from "../hidden-from-ai/store";
import { homePage } from "../workspace/home-page";
import { MemoryVault } from "../workspace/preview/memory-vault";
import { useWorkspace } from "../workspace/store";
import { derive } from "../workspace/store-layout";
import { initialLayout } from "../workspace/tabs";
import { designHome, designWords } from "./design-home";
import { HOME_PARTS, partLink } from "./parts";

const state = () => useWorkspace.getState();
const waiting = () => useReadyActions.getState()[useChat.getState().active!];
let chat: Scripted;
let vault: MemoryVault;

beforeEach(async () => {
  localStorage.clear();
  chat = scriptedChat();
  resetChat(chat);
  drafts.clear();
  useShell.setState({ miniOpen: false, chatOpen: false });
  useHiddenStore.setState({ choices: {}, places: new Map(), paths: new Set() });
  useWorkspace.setState({ ...derive(initialLayout()), notes: [], recent: [], toasts: [], ready: false });
  vault = new MemoryVault({ "library/a.md": "---\ntitle: Alpha\n---\nA\n" });
  await state().connect({ client: vault });
});

describe("Ask AI to design Home", () => {
  it("makes Home a page where it is none, opens a chat about it, and waits for the person", async () => {
    await designHome();
    const home = homePage(state().notes)!;
    expect(state().place.path).toBe(home.path);
    expect(useShell.getState().miniOpen).toBe(true);
    expect(chat.requests).toEqual([]);
    expect(waiting()).toMatchObject({ title: "Design Home", words: designWords(home.title) });
    const thread = useChat.getState().threads[useChat.getState().active!]!;
    expect(thread.context.map((c) => c.ref)).toEqual([[home.path]]);
    expect(thread.follow).toBe(false);
  });

  it("is about the page that is Home already, and makes no other", async () => {
    state().noteChanged((await vault.updateProps("library/a.md", { home: true })).meta);
    await designHome();
    expect(state().notes).toHaveLength(1);
    expect(waiting()!.words).toContain("“Alpha”");
  });

  it("says that Home is hidden from AI, and starts no chat about it", async () => {
    state().noteChanged((await vault.updateProps("library/a.md", { home: true })).meta);
    vi.spyOn(vault, "hiddenFromAi").mockResolvedValue({ choices: {}, paths: ["library/a.md"] });
    await designHome();
    expect(state().toasts.at(-1)!.text).toBe("“Alpha” is hidden from AI. Its “…” menu shows it to AI again");
    expect(useChat.getState().order).toEqual([]);
  });

  it("changes nothing without a provider to ask, and leads to where one is set up", async () => {
    resetChat(scriptedChat([]));
    await designHome();
    expect(homePage(state().notes)).toBeNull();
    expect(state().toasts.at(-1)).toMatchObject({ text: "Set up an AI provider in Settings to have it design your Home", action: { label: "Set up" } });
    expect(useShell.getState().miniOpen).toBe(false);
  });

  it("names every part of Home as it is written in a page", () => {
    const words = designWords("Home");
    for (const part of HOME_PARTS) expect(words).toContain(`\`![[${partLink(part)}]]\``);
  });
});
