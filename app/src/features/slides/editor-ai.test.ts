import type { AiRequest } from "@kasten-slides/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { send, chat, followSlide, restoreDeckThread } = vi.hoisted(() => ({
  followSlide: vi.fn(),
  send: vi.fn(),
  chat: { providers: null as unknown[] | null, loadProviders: vi.fn() },
  restoreDeckThread: vi.fn(async (): Promise<string | { failed: string }> => "t-1"),
}));
vi.mock("../chat/store", () => ({ useChat: { getState: () => ({ send, ...chat }) } }));
vi.mock("./ai-thread", () => ({ restoreDeckThread, followSlide, currentSlideChip: () => undefined, slideChip: (where: { deckPath: string; slideId: string }) => [where.deckPath, where.slideId] }));

import { editorAi } from "./editor-ai";

const request: AiRequest = { task: "shorten", prompt: "Shorten the text on slide 2.", deckPath: "projects/Talks/decks/a.deck", slideId: "s-1", slideNumber: 2, slideTitle: "Results", elementIds: ["e-1"] };

beforeEach(() => {
  send.mockReset();
  chat.loadProviders.mockClear();
  restoreDeckThread.mockClear();
});

describe("the editor's assistant", () => {
  it("gives the request to the deck's own chat thread, as the person's message", async () => {
    send.mockResolvedValue(true);
    const outcome = await editorAi("projects/Talks/decks/a.deck").ai?.ask(request);
    expect(outcome).toEqual({ status: "sent" });
    expect(restoreDeckThread).toHaveBeenCalledWith("projects/Talks/decks/a.deck");
    expect(send).toHaveBeenCalledWith("t-1", request.prompt, [], ["projects/Talks/decks/a.deck"]);
    expect(followSlide).toHaveBeenCalledWith("t-1", ["projects/Talks/decks/a.deck", "s-1"], null);
  });

  it("reads the providers first when the assistant's tab was never open, and sends nothing into another chat than the deck's", async () => {
    send.mockResolvedValue(true);
    await editorAi("a.deck").ai?.ask(request);
    expect(chat.loadProviders).toHaveBeenCalledTimes(1);
    restoreDeckThread.mockResolvedValueOnce({ failed: "t-0" });
    send.mockClear();
    expect((await editorAi("a.deck").ai?.ask(request))?.status).toBe("refused");
    expect(send).not.toHaveBeenCalled();
  });

  it("says why when the chat would not take it", async () => {
    send.mockResolvedValue(false);
    const outcome = await editorAi("a.deck").ai?.ask(request);
    expect(outcome?.status).toBe("refused");
    expect(outcome && "message" in outcome && outcome.message).toMatch(/an AI is set up in Settings/);
  });

  it("says that there is no assistant when no provider is set up", async () => {
    send.mockResolvedValue(false);
    chat.providers = [];
    expect((await editorAi("a.deck").ai?.ask(request))?.status).toBe("unavailable");
    chat.providers = null;
  });

  it("says why when sending fails", async () => {
    send.mockRejectedValue(new Error("No network."));
    expect(await editorAi("a.deck").ai?.ask(request)).toEqual({ status: "refused", message: "No network." });
  });

  it("is not offered for a deck kept nowhere", () => {
    expect(editorAi("")).toEqual({});
  });
});
