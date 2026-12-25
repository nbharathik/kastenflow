// Help from the assistant inside the Slides editor (Tools → Write with AI): the editor works out the request, and this sends it to the
// deck's own chat thread, the one the editor's assistant tab shows. The assistant then changes the deck with its deck tools, so what it
// does is marked for the person, waits for review where the mode says so, and is undone like any of its work.

import type { AiOutcome, AiRequest, EditorAiHost } from "@kasten-slides/react";

import { hasNoProvider } from "../chat/no-provider";
import { useChat } from "../chat/store";
import { currentSlideChip, followSlide, restoreDeckThread, slideChip } from "./ai-thread";

/** The editor's assistant for the deck at `path`; none when the deck is kept nowhere (the assistant works on decks in the vault). */
export function editorAi(path: string): { ai?: EditorAiHost } {
  if (!path) return {};
  return {
    ai: {
      async ask(request: AiRequest): Promise<AiOutcome> {
        try {
          // Asked before the assistant's tab was ever open: the providers and the deck's chat of an earlier run are read first, so that the
          // request goes to the chat the tab shows.
          const chat = useChat.getState();
          if (chat.providers === null) await chat.loadProviders();
          const thread = await restoreDeckThread(path);
          if (typeof thread !== "string") return { status: "refused", message: "The chat of this deck could not be read. Retry or start a new one in the assistant." };
          // Which deck and slide it is about goes with the message; the tab, just opened, may not have said so yet.
          if (!currentSlideChip(path)) followSlide(thread, slideChip({ ...request, deckPath: path }), null);
          const sent = await useChat.getState().send(thread, request.prompt, [], [path]);
          if (sent) return { status: "sent" };
          const none = hasNoProvider(useChat.getState().providers);
          return { status: none ? "unavailable" : "refused", message: "The assistant could not take that. Check that an AI provider is set up in Settings." };
        } catch (error) {
          return { status: "refused", message: error instanceof Error ? error.message : "The assistant could not take that." };
        }
      },
    },
  };
}
