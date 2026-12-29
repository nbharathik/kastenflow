// What a person calls the program that wrote in a page, and its colour.

import { clientHue } from "../review/words";
import type { Writer } from "../pages/editor/take-in-motion";

const KNOWN: readonly (readonly [RegExp, string])[] = [
  [/^claude/i, "Claude"],
  [/^codex/i, "Codex"],
  [/^gemini/i, "Gemini"],
  [/^chat$/i, "The chat"],
];

/** "Claude" for `claude-code`; other clients by their own name. */
export function agentName(client: string): string {
  const known = KNOWN.find(([pattern]) => pattern.test(client));
  if (known) return known[1];
  const words = client.replace(/[-_]+/g, " ").trim();
  return words ? words[0]!.toUpperCase() + words.slice(1) : "An agent";
}

export const writerOf = (client: string): Writer => ({ name: agentName(client), hue: clientHue(client) });
