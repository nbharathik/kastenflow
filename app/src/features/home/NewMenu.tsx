// "+ New": the one button that starts anything, in place of a row of buttons.

import { usePluginsVersion } from "../../plugins/registry";
import { Menu, type MenuEntry } from "../../shell/Menu";
import { Icon } from "../../ui/Icon";
import { useKeys } from "../shortcuts/store";
import { type HomeAction, newActions } from "./actions";

/** An action as a menu row; one with choices opens them as a list beside the menu. */
export function entryOf(action: HomeAction): MenuEntry {
  const icon = <Icon name={action.icon} className="size-4" />;
  if (action.choices) return { label: action.label, icon, submenu: action.choices.map(entryOf) };
  return { label: action.label, icon, hint: action.keys || undefined, onSelect: action.run };
}

export function NewMenu() {
  // The list is read anew when a plugin has loaded (some come after the window) and when a key was changed.
  usePluginsVersion();
  useKeys((s) => s.keymap);
  const items: MenuEntry[] = newActions().map(entryOf);
  return (
    <Menu label="New" items={items} buttonClass="ui-btn is-primary is-lg">
      <Icon name="plus" className="size-4" />
      New
    </Menu>
  );
}
