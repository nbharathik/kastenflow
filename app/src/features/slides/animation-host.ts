// The living animations of a deck, on the vault's own calls: opened with the files their inputs name, kept in assets/, changed as one
// step of undo, and asked of the deck's own assistant.

import type { AnimationHost, AnimationRequest } from "@kasten-slides/react";

import type { VaultClient } from "../../lib/vault/types";
import { useChat } from "../chat/store";
import { threadOfDeck } from "./ai-thread";
import { assetFilesChanged, onAssetFiles } from "./events";

/** Says where the frame of a program comes from. The window must know it before the first one runs, and not before that. */
const ready = async (): Promise<void> => void (await import("../animations/setup"));

/** What the assistant is told: what is wanted, where it goes, and which tool makes it. */
export function animationPrompt(deck: string, { prompt, path, slideId, elementIds = [] }: AnimationRequest): string {
  const slide = slideId ? `slide ${slideId} of ${deck}` : `the slide I am looking at in ${deck}`;
  const about = elementIds.length > 0 ? ` (element${elementIds.length > 1 ? "s" : ""} ${elementIds.join(", ")})` : "";
  const task = path
    ? `Change the living animation ${path} on ${slide}${about}. Read its program first and keep what I did not ask to change.`
    : `Make a living animation for ${slide}${about} and put it there.`;
  return `${task} Use the animation tool of the deck tools, look at the pictures of its steps, and put right what it reports.\n\n${prompt.trim()}`;
}

export function animationHost(client: VaultClient, deck: string, notify: (message: string, how?: "failed") => void): { animations: AnimationHost } {
  /** The program's own name, by the hash of the file it was opened from: Play allows the program that was shown, not one written since. */
  const shown = new Map<string, string>();
  return {
    animations: {
      ready,
      async open(path) {
        const [{ openAnimation }] = await Promise.all([import("../animations/use-animation"), ready()]);
        const { doc, inputs, known } = await openAnimation(client, path);
        shown.set(doc.hash, doc.codeHash);
        return { text: doc.text, inputs, known, hash: doc.hash };
      },
      async allow(_path, hash) {
        const code = shown.get(hash);
        if (!code) throw new Error("This animation changed since it was opened. Look at it again first.");
        await client.allowAnimation(code);
      },
      watch: onAssetFiles,
      async list() {
        return (await client.animations()).map(({ path, title, description, width, height, steps }) => ({ path, title, description, width, height, steps: Math.max(steps.length, 1) }));
      },
      async create({ title, text }) {
        const { readAnimation } = await import("@kasten-slides/animation/file");
        const { settings, code, still } = readAnimation(text);
        return (await client.createAnimation({ settings: { ...settings, title }, code, still })).path;
      },
      async change(path, change, hash) {
        const { hash: next } = await client.editAnimation(path, change, hash ?? null);
        // Whoever shows it hears of it at once, and not when the file is next seen to have changed.
        assetFilesChanged([path]);
        return next;
      },
      ...(deck
        ? {
            ask(request: AnimationRequest) {
              const refused = (error?: unknown) => notify(error instanceof Error ? error.message : "The assistant could not take that. Check that an AI provider is set up in Settings.", "failed");
              void useChat
                .getState()
                .send(threadOfDeck(deck), animationPrompt(deck, request))
                .then((sent) => sent || refused(), refused);
            },
          }
        : {}),
    },
  };
}
