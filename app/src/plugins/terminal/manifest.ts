// What the catalogue says about the terminal plugin. Kept apart from the
// contributions so the catalogue (read at start-up) pulls in none of its code.
// Its switch is this computer's: it starts programs that are installed here.

import type { PluginManifest } from "../types";

export const TERMINAL_MANIFEST: PluginManifest = {
  id: "terminal",
  name: "Terminal",
  summary: "Run Claude Code, Codex or a shell beside your notes, and see and undo what an agent changed.",
  icon: "terminal",
  version: "1.2.6",
  defaultOn: true,
  scope: "computer",
};
