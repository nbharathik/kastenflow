// Writing the day of a talk into its deck: the Slides core makes the new text (`set_present`), so nothing else in the file changes, and the
// vault saves it as one change that Undo takes back.

import { DeckEngine, loadSlides, type TalkDay } from "@kasten-slides/wasm";

import { type VaultClient, saveDecksWasStale } from "../../../lib/vault/types";
import { flushPath } from "../../workspace/page/open-page";
import type { UndoNotice } from "../../workspace/notices";
import { useWorkspace } from "../../workspace/store";
import { undoCommitted } from "../../workspace/undo";
import { deckFilesChanged } from "../events";
import { learnTalk } from "./facts";
import { keepTalkMinutes } from "./open-deck";

/** The deck's text with another day; null takes it away. The same text when nothing changes. */
export function withTalk(text: string, change: (now: TalkDay | null) => TalkDay | null): { text: string; before: TalkDay | null; id: string; minutes: number | null } {
  const engine = DeckEngine.open(text);
  try {
    const before = engine.deck.present.talkDay ?? null;
    const next = change(before);
    if (JSON.stringify(next) === JSON.stringify(before)) return { text, before, id: engine.deck.id, minutes: before?.minutes ?? null };
    engine.apply("set_present", { talkDay: next ?? { day: "" } });
    return { text: engine.save(), before, id: engine.deck.id, minutes: next?.minutes ?? null };
  } finally {
    engine.dispose();
  }
}

export interface Saved {
  /** Takes it back; undefined when nothing was changed. */
  undo?: UndoNotice;
}

/** Changes the day of the deck at `path`. `message` is the line its history has for it. */
export async function saveTalk(client: VaultClient, path: string, message: string, change: (now: TalkDay | null) => TalkDay | null): Promise<Saved> {
  // It may be open, with edits that are not in its file yet.
  await flushPath(path);
  const [file] = await Promise.all([client.deck(path), loadSlides()]);
  const made = withTalk(file.text, change);
  if (made.text === file.text) return {};
  let commit: string | null;
  try {
    ({ commit } = await client.saveDecks({ message, edits: [{ path, baseHash: file.hash, text: made.text }] }));
  } catch (error) {
    if (saveDecksWasStale(error)) throw new Error("The deck changed at the same moment, so nothing was saved. Try again.", { cause: error });
    throw error;
  }
  // The presenter's clock counts against the time there is. Without one the length set there stays.
  if (made.minutes !== null) keepTalkMinutes(made.id, made.minutes);
  learnTalk(client.label, path, made.text);
  deckFilesChanged([path]);
  const back = () => {
    if (made.before?.minutes) keepTalkMinutes(made.id, made.before.minutes);
    learnTalk(client.label, path, file.text);
    deckFilesChanged([path]);
  };
  return {
    undo: undoCommitted(commit, { then: back }) ?? {
      // No history here: the day as it was is written again, and what was changed since in the deck stays.
      label: "Undo",
      run: async () => {
        await saveTalk(client, path, message, () => made.before);
        return true;
      },
    },
  };
}

/** Says what was done, with its Undo; or why it was not. Answers whether it was. */
export async function toldTalk(said: string, work: () => Promise<Saved>): Promise<boolean> {
  const { toast } = useWorkspace.getState();
  try {
    const { undo } = await work();
    if (undo) toast(said, undo);
    return true;
  } catch (error) {
    toast(`Not saved: ${error instanceof Error ? error.message : String(error)}`, "failed");
    return false;
  }
}
