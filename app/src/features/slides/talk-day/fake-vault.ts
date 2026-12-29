// A vault of decks in memory, for the tests of this folder.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { DeckEngine, loadSlides, type TalkDay } from "@kasten-slides/wasm";
import { vi } from "vitest";

import type { DeckInfo, VaultClient } from "../../../lib/vault/types";

export const loadEngine = async () => loadSlides(await readFile(join(import.meta.dirname, "../../../../../packages/slides-wasm/pkg/slides_wasm_bg.wasm")));

export function deckText(title: string, seed: number, talkDay?: TalkDay): string {
  const engine = DeckEngine.create(title, "Light", seed, { size: { w: 960, h: 540 }, examples: true });
  try {
    if (talkDay) engine.apply("set_present", { talkDay });
    return engine.save();
  } finally {
    engine.dispose();
  }
}

export const infoOf = (title: string, modified = 1): DeckInfo => ({ path: `library/${title.toLowerCase().replace(/\s+/g, "-")}.deck`, title, project: null, slides: 4, modified, size: 100, problem: null });

/** Decks by title; every save is kept in `texts`, and `takeBack` puts the one before back. */
export function fakeVault(decks: Record<string, string>) {
  const texts = new Map(Object.entries(decks).map(([title, text]) => [infoOf(title).path, text]));
  const infos = Object.keys(decks).map((title) => infoOf(title));
  let made = 0;
  const client = {
    kind: "desktop",
    label: "Vault",
    decks: vi.fn(async () => infos.map((info) => ({ ...info }))),
    deck: vi.fn(async (path: string) => {
      const text = texts.get(path);
      if (text === undefined) throw new Error("There is no such deck");
      return { path, text, hash: `h${text.length}`, modified: 1 };
    }),
    saveDecks: vi.fn(async ({ edits }: { edits: { path: string; text: string }[] }) => {
      for (const { path, text } of edits) {
        texts.set(path, text);
        infos.find((info) => info.path === path)!.modified += 1;
      }
      return { commit: null, paths: edits.map((edit) => edit.path) };
    }),
    createDeck: vi.fn(async (_title: string, _project: string | null, text: string) => {
      const path = `library/made-${++made}.deck`;
      texts.set(path, text);
      return path;
    }),
    nameVersion: vi.fn(async () => "v1"),
    saveDownload: vi.fn(async (name: string) => name),
    references: vi.fn(async () => []),
  };
  return { client: client as unknown as VaultClient & typeof client, texts };
}
