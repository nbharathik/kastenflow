// The preview's stand-in for a model that looks things up: asked to "look up"
// or "search my notes", it lists pages of the preview's vault and reads the
// first, so its steps and "What the AI saw" have something true to show.

import type { VaultClient } from "../../../lib/vault/types";
import type { ChatEvent } from "../types";

const ASKED = /\b(?:look up|search (?:my|the) (?:notes|pages))\b/i;

export const asksToRead = (text: string): boolean => ASKED.test(text);

/** Plays a search and a read, without the pages in `hidden`. */
export async function playReading(vault: VaultClient, hidden: ReadonlySet<string>, say: (event: Omit<ChatEvent, "chat" | "turn">) => void, id: () => string): Promise<void> {
  const pages = (await vault.list()).filter((note) => (note.kind === "page" || note.kind === "card") && !hidden.has(note.path)).slice(0, 4);
  const search = id();
  say({ kind: "tool", tool: { id: search, name: "search", input: { query: "plan" } } });
  say({ kind: "toolResult", result: { id: search, ok: true, summary: `Searched for “plan”: ${pages.length} notes`, paths: [], seen: pages.map((note) => note.path) } });
  const first = pages[0];
  if (!first) return;
  const read = id();
  say({ kind: "tool", tool: { id: read, name: "read_note", input: { note: first.title } } });
  say({ kind: "toolResult", result: { id: read, ok: true, summary: `Read “${first.title}”`, paths: [first.path], seen: [first.path] } });
}
