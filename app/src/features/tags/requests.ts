// Asking for a new tag from anywhere (the box of Ctrl+K): the request waits
// here and the Tag Database, opened for it, shows the field for its name.

import { create } from "zustand";

import { useWorkspace } from "../workspace/store";

export const useNewTag = create<{ asked: boolean }>()(() => ({ asked: false }));

export const askNewTag = (asked: boolean): void => useNewTag.setState({ asked });

/** Opens the Tag Database with the field for a new tag's name. */
export function newTag(): void {
  askNewTag(true);
  useWorkspace.getState().go({ view: "tags" });
}
