// The to-dos that came due, for the window to show, and whether it should ask
// about reminders at all (app/src-tauri/src/reminders decides both). This
// much is in the window's start; the panel loads when there is something.

import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";

import type { TaskRow } from "../../lib/vault/types";

interface Waiting {
  /** The first is the one on show. */
  due: readonly TaskRow[];
  /** The vault has a to-do with an hour, and nobody said yet whether to be reminded. */
  ask: boolean;
}

export const useReminders = create<Waiting>(() => ({ due: [], ask: false }));

export const isReminding = (s: Waiting): boolean => s.ask || s.due.length > 0;

/** The same to-do at the same hour. */
const same = (a: TaskRow, b: TaskRow) => a.path === b.path && a.line === b.line && a.due === b.due && a.at === b.at;

/** Takes over what waits. It stays until it is answered, also while the window is hidden. */
export async function takeReminders(): Promise<void> {
  const { due, ask } = await invoke<Waiting>("reminders_waiting");
  useReminders.setState((s) => ({ ask, due: [...s.due.filter((old) => !due.some((row) => same(row, old))), ...due] }));
}

/** Off the panel: it was answered, or left for now. */
export const letGo = (row: TaskRow): void => useReminders.setState((s) => ({ due: s.due.filter((one) => one !== row) }));
