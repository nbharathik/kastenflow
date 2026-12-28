// "Project" in a menu: what is done to a whole project now and then, one step
// away and the same from its page, its row in the sidebar and its card.

import type { NoteMeta } from "../../lib/vault/types";
import type { MenuEntry, MenuSubmenu } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import { organiseItems } from "../organise/menu";
import { backItem } from "./back/request";
import { askToExport } from "./export/request";
import { homeItem, saveSetupItem, smartProjectItems, talkItem, templateItems } from "./home-menu";

/** The row and its list. `more`: what is said of it at the end, where the menu it is in does not show it by itself. */
export function wholeProjectItem(note: NoteMeta, more: MenuEntry[] = []): MenuSubmenu {
  return {
    label: "Project",
    icon: <Icon name="project" className="size-4" />,
    submenu: [
      ...organiseItems(note),
      talkItem(note),
      "divider",
      homeItem(note),
      ...templateItems(note),
      ...smartProjectItems(note),
      "divider",
      ...backItem(note.project),
      // A copy of the project as a folder outside the vault: shown in a dialog before anything is written.
      { label: "Export project…", icon: <Icon name="upload" className="size-4" />, onSelect: () => askToExport(note.project) },
      saveSetupItem(note.project),
      ...(more.length > 0 ? ["divider" as const, ...more] : []),
    ],
  };
}
