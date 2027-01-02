// The words of a ready-made part, as the window asks for them: what each entry is called, what it says, and how many there can be. The words
// it starts with are the engine's own (`PartKind::starter`), and a test holds the two together.

import type { PartItem } from "@kasten-slides/wasm";

import type { BlockKind } from "../ideas/blocks.ts";

export interface PartWords {
  /** One entry: "Step". */
  entry: string;
  /** What its first line is, and its second where it has one. */
  title: string;
  text?: string;
  /** The second is a line for each point. */
  points?: boolean;
  /** The most that can still be read. */
  most: number;
  /** It always has this many. */
  fixed?: boolean;
  starter: readonly PartItem[];
}

const items = (titles: readonly string[], text?: string): PartItem[] => titles.map((title) => ({ title, ...(text === undefined ? {} : { text }) }));

export const PART_WORDS: Readonly<Record<BlockKind, PartWords>> = {
  agenda: { entry: "Part", title: "What it is about", most: 8, starter: items(["Where we start", "What we did", "What we found", "What comes next"]) },
  timeline: { entry: "Date", title: "Date", text: "What happened", most: 6, starter: [...items(["First date", "Second date", "Third date"], "What happened"), { title: "Today", text: "Where it stands" }] },
  steps: { entry: "Step", title: "Name", text: "What is done", most: 5, starter: items(["First", "Then", "Last"], "What is done, in a line or two") },
  comparison: { entry: "Side", title: "Name", text: "Its points, one to a line", points: true, most: 3, starter: items(["The first", "The second"], "What it is good at\nWhat it costs\nWho it suits") },
  "two-by-two": { entry: "Field", title: "Name", text: "What belongs here", most: 4, fixed: true, starter: items(["First field", "Second field", "Third field", "Fourth field"], "What belongs here") },
  team: { entry: "Person", title: "Name", text: "Role", most: 5, starter: items(["Name Surname", "Name Surname", "Name Surname"], "Role") },
  quote: { entry: "Quote", title: "Words", text: "Who said it, and where", most: 1, fixed: true, starter: items(["The words, in a sentence or two."], "Who said it, and where") },
  "key-number": { entry: "Number", title: "Number", text: "What it counts", most: 1, fixed: true, starter: items(["42"], "What the number counts, in a line") },
};
