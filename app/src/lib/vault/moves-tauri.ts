// Moving text between pages through Tauri commands, each a one-to-one wrapper
// over a kasten-core op (app/src-tauri/src/commands/moves.rs).

import { invoke } from "@tauri-apps/api/core";

import type { MergedNotes, MovedBlocks, MoveOps } from "./move-types";

export const tauriMoves: MoveOps = {
  moveBlocks: (path, base, lines, to) => invoke<MovedBlocks>("move_blocks", { path, base, lines, to }),
  mergeNotes: (into, from) => invoke<MergedNotes>("merge_notes", { into, from }),
};
