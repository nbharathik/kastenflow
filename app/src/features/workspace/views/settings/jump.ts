// Opening Settings at a group, a row in it, or a search, as the palette, a
// link from another view and a toast's button do. The target waits here until
// the Settings window is drawn (or, when it already is, is taken at once).
// Names it understands: a group's title or id ("History and backup",
// "history"), a path ("settings/ai", "kasten:settings/appearance/appearance.zoom")
// or a setting's entry id.

import { create } from "zustand";

import { useWorkspace, type OpenHow } from "../../store";
import type { SettingsTarget } from "./index";

/** A name stays text here and is understood where Settings is drawn
 * (`settingsTarget` in index.ts): this file is in the first page's bundle and
 * the whole list of settings is not, so it must not import it. */
export type JumpTarget = SettingsTarget | string;

export const useSettingsJump = create<{ target: JumpTarget | null }>(() => ({ target: null }));

/** Opens Settings where `where` says. A name it does not know opens Settings as it is. */
export function openSettingsAt(where: JumpTarget, how: OpenHow = "here"): void {
  useSettingsJump.setState({ target: where });
  const { place, go } = useWorkspace.getState();
  if (place.view === "settings" && how === "here") return;
  go({ view: "settings" }, how);
}

/** The target Settings should show first, once. */
export function takeSettingsJump(): JumpTarget | null {
  const { target } = useSettingsJump.getState();
  useSettingsJump.setState({ target: null });
  return target;
}
