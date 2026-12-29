// Changes of a tag that reach every note carrying it, through the core's
// commands (app/src-tauri/src/commands/tag_changes.rs).

import { invoke } from "@tauri-apps/api/core";

import type { PropertyReport, TagChangeOps, TagRename } from "./tag-change-types";

export const tauriTagChanges: TagChangeOps = {
  planTagProperties: (tag, change) => invoke<PropertyReport>("plan_tag_properties", { tag, change }),
  changeTagProperties: (tag, change) => invoke<PropertyReport>("change_tag_properties", { tag, change }),
  planTagRename: (from, to) => invoke<TagRename>("plan_tag_rename", { from, to }),
  renameTag: (from, to) => invoke<TagRename>("rename_tag", { from, to }),
  undoTagChange: (id) => invoke<void>("undo_tag_change", { id }),
};
