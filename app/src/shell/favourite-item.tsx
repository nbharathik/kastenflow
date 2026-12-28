// "Add to Favourites" for anything that can be one: in its menu, and as the
// star in the row above it.

import { keyHint } from "../features/shortcuts/store";
import { usePrefs } from "../features/workspace/prefs";
import { Icon } from "../ui/Icon";
import type { PaneAction } from "../ui/PaneBar";
import type { MenuItem } from "./menu-types";

export const favouriteItem = (path: string): MenuItem => {
  const { favourites, toggleFavourite } = usePrefs.getState();
  return { label: favourites.includes(path) ? "Remove from Favourites" : "Add to Favourites", icon: <Icon name="star" className="size-4" />, onSelect: () => toggleFavourite(path) };
};

/** The star in the row above it. `on`: it is one already. */
export function starAction(path: string, on: boolean): PaneAction {
  const label = on ? "Remove from Favourites" : "Add to Favourites";
  return { id: "star", label, icon: "star", iconClass: `size-[17px] ${on ? "fill-current text-favourite" : ""}`, active: on, keys: path.endsWith(".md") ? keyHint("favourite-page") : undefined, onSelect: () => usePrefs.getState().toggleFavourite(path) };
}
