// Which projects are Studios: a project kind chosen when it is made and never changed. The app asks
// the core (`studio_list`) because the kind is in the project page's header, not in the note list.
// This file is all the main bundle holds of Studios besides a row and a lazy import; the view, the
// dialog and the bridge live in their own chunks.

import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

import { inTauri } from "../../lib/api";

export interface StudioInfo {
  /** The project's folder name under `projects/`. */
  folder: string;
  /** The project page's path. */
  path: string;
  title: string;
}

interface StudiosState {
  folders: ReadonlySet<string>;
  load(): Promise<void>;
}

const NONE: ReadonlySet<string> = new Set();

function same(a: ReadonlySet<string>, b: readonly StudioInfo[]): boolean {
  return a.size === b.length && b.every((s) => a.has(s.folder));
}

export const useStudios = create<StudiosState>((set, get) => ({
  folders: NONE,
  async load() {
    if (!inTauri()) return;
    try {
      const list = await invoke<StudioInfo[]>("studio_list");
      if (!same(get().folders, list)) set({ folders: new Set(list.map((s) => s.folder)) });
    } catch {
      // No vault is open yet, or the app is older: nothing is a Studio.
    }
  },
}));

/** Whether the project in this folder is a Studio. */
export function isStudio(folder: string | null | undefined): boolean {
  return !!folder && useStudios.getState().folders.has(folder);
}
