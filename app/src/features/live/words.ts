// The words of the bar that tells of a change to an open page.

import { agentName } from "./names";

/** "Claude", "Claude and Codex", "Claude, Codex and Gemini"; each once. */
export function namesOf(clients: readonly string[]): string {
  const names = [...new Set(clients.map(agentName))];
  return names.length < 2 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)!}`;
}

/** "Claude changed 4 blocks". */
export function cameWords(clients: readonly string[], blocks: number): string {
  const what = `${blocks} ${blocks === 1 ? "block" : "blocks"}`;
  return clients.length > 0 ? `${namesOf(clients)} changed ${what}` : `${what[0]!.toUpperCase()}${what.slice(1)} changed outside KastenFlow`;
}

/** "3 places below". */
export const placesWords = (count: number, where: "above" | "below"): string => `${count} ${count === 1 ? "place" : "places"} ${where}`;
