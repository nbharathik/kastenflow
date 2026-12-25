// Opening and closing the Settings window. Every way in comes through here:
// the menu, the palette, a link in another view, a toast's button. It can name
// a group, a row in it or words to search for; the window shows that once it
// is drawn, or at once when it is open already. Names it understands: a group's
// title or id ("Backup and sync", "backup"), what a group had a page of its own
// for ("History"), a path ("settings/ai", "kasten:settings/appearance/appearance.zoom")
// or a setting's entry id.

import { create } from "zustand";

import { useWorkspace } from "../../store";
import type { Place } from "../../tabs";
import type { SettingsTarget } from "./index";

/** A name stays text here and is understood where Settings is drawn
 * (`settingsTarget` in index.ts): this file is in the first page's bundle and
 * the whole list of settings is not, so it must not import it. */
export type JumpTarget = SettingsTarget | string;

interface SettingsJump {
  /** Whether the window is open. */
  open: boolean;
  /** Where it should go next. */
  target: JumpTarget | null;
  /** What was typed in the search before the settings themselves had loaded. */
  typed: string;
}

export const useSettingsJump = create<SettingsJump>(() => ({ open: false, target: null, typed: "" }));

/** Opens Settings where `where` says: at the group used last when it says nothing, or a name nobody knows. The pages, tabs
 * and the way back stay as they are. */
export const openSettingsAt = (where: JumpTarget = {}): void => useSettingsJump.setState({ open: true, target: where });

/** Closes the window, as it is. What asks about a half-filled form first is `leave` (drafts.ts). */
export const closeSettings = (): void => useSettingsJump.setState({ open: false, target: null, typed: "" });

/** From a row in Settings to a view: the window closes, and the view opens where the page is. */
export function goFromSettings(place: Place): void {
  closeSettings();
  useWorkspace.getState().go(place);
}

/** From a row in Settings to a page, in a tab of its own: the window closes also when that page is in front already. */
export function openFromSettings(path: string): void {
  closeSettings();
  useWorkspace.getState().openPath(path, "tab");
}

/** The target Settings should show first, once. */
export function takeSettingsJump(): JumpTarget | null {
  const { target } = useSettingsJump.getState();
  useSettingsJump.setState({ target: null });
  return target;
}
