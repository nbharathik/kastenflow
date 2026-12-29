// Hidden from AI through Tauri commands, each a one-to-one wrapper over a
// kasten-core op (app/src-tauri/src/commands/hidden.rs).

import { invoke } from "@tauri-apps/api/core";

import type { HiddenFromAi, HiddenOps } from "./hidden-types";
import type { NoteFile } from "./note-types";

export const tauriHidden: HiddenOps = {
  hiddenFromAi: () => invoke<HiddenFromAi>("hidden_from_ai"),
  setHiddenFromAi: (path, hidden) => invoke<NoteFile | null>("set_hidden_from_ai", { path, hidden }),
};
