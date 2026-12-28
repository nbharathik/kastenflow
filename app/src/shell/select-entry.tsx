// "Select" in the menu of everything that can be picked: the same words, icon
// and key in every list, so that picking several begins the same way in each.
// Once one is picked every row shows its checkbox, and a click does the rest.

import { Icon } from "../ui/Icon";
import type { ListKeys } from "../ui/useListKeys";
import type { MenuItem } from "./menu-types";

export const selectItem = (picked: boolean, onSelect: () => void): MenuItem => ({
  label: picked ? "Unselect" : "Select",
  icon: <Icon name="circle-check" className="size-4" />,
  hint: "X",
  onSelect,
});

/** For a row of a list with keys (useListKeys). */
export const selectEntry = (keys: ListKeys, id: string): MenuItem => selectItem(keys.state.picked.has(id), () => keys.pick(id));
