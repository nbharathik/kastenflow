// Text the preview says was removed from its pages once, to see the search in
// old versions with. The last removed first.

import type { OldText } from "../../../lib/vault/types";

type Sample = Omit<OldText, "marks" | "gone">;

const DAY = 86_400_000;
const START = Date.now();

const sample = (path: string, title: string, days: number, by: string | null, text: string): Sample => ({
  path,
  title,
  text,
  by,
  removed: START - days * DAY,
  commit: `old-sample-${days}`,
  before: `old-sample-${days}-before`,
});

export const oldSamples: readonly Sample[] = [
  sample("library/welcome-to-kasten.md", "Welcome to KastenFlow", 1, null, "Write the page first and choose where it belongs later."),
  sample("library/welcome-to-kasten.md", "Welcome to KastenFlow", 12, "claude-code", "- A page about one idea is easier to find again than a page about everything, so split a long page once you notice that you scroll to find your place in it."),
  sample("library/reading-group.md", "Reading group", 40, null, "We meet in the small room behind the library, every second Thursday at six. Bring one page you want to talk about."),
  sample("library/reading-group.md", "Reading group", 400, "claude-code", "Idea for spring: read the notes of another group and write back to them."),
];
