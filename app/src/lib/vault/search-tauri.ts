// Search through Tauri commands, each a one-to-one wrapper over a
// kasten-core op (app/src-tauri/src/commands/search.rs).

import { invoke } from "@tauri-apps/api/core";

import type { FoundNotes, OldText, OldTextState, Passage, SearchOps } from "./search-types";

export const tauriSearch: SearchOps = {
  findNotes: (request) => invoke<FoundNotes>("find_notes", { request }),
  findPassages: (path, query, limit) => invoke<Passage[]>("find_passages", { path, query, limit: limit ?? null }),
  searchOldText: (query, limit) => invoke<OldText[]>("search_old_text", { query, limit: limit ?? null }),
  oldTextState: () => invoke<OldTextState>("old_text_state"),
  setOldText: (on) => invoke<OldTextState>("set_old_text", { on }),
};
