// "Add to Favourites" in the menu of anything that can be one.

import { usePrefs } from "../features/workspace/prefs";
import { Icon } from "../ui/Icon";
import type { MenuItem } from "./menu-types";

export const favouriteItem = (path: string): MenuItem => {
  const { favourites, toggleFavourite } = usePrefs.getState();
  return { label: favourites.includes(path) ? "Remove from Favourites" : "Add to Favourites", icon: <Icon name="star" className="size-4" />, onSelect: () => toggleFavourite(path) };
};
