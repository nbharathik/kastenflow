// Opening a view from the sidebar, whether it is the one open, and the menu on
// its right-click.

import { useState, type MouseEvent, type ReactNode } from "react";

import { editorKeys } from "../features/shortcuts/editor-keys";
import { journalOf } from "../features/journal/day-path";
import { goToSlides } from "../features/slides/return-to-slides";
import { isHomePlace } from "../features/workspace/home-page";
import { useWorkspace, type OpenHow } from "../features/workspace/store";
import { openSettingsAt } from "../features/workspace/views/settings/jump";
import { Icon } from "../ui/Icon";
import { placeOfNav, showsNav, type NavItem } from "./nav";
import type { NavPins } from "./nav-pins";
import { openEntries } from "./open-menu";
import { PointMenu } from "./PointMenu";

/** Whether `id` is the view in the focused tab; a page in the journal folder is the journal, and a project's journal is the project. */
export function useActive(id: string): boolean {
  return useWorkspace(({ place, notes }) => {
    if (id === "home") return isHomePlace(notes, place);
    if (id === "journal") return place.view === "journal" ? journalOf(place.path) === null : place.view === "page" && Boolean(place.path?.startsWith("journal/"));
    return showsNav(place, id);
  });
}

/** Opens a view the way asked. */
export function openView(id: string, how: OpenHow = "here"): void {
  // From inside a deck, the page of all decks takes a tab of its own.
  if (id === "slides") return goToSlides(how);
  // Settings is a window over the app, so there is no tab or pane to open it in.
  if (id === "settings") return openSettingsAt();
  useWorkspace.getState().go(placeOfNav(id), how);
}

type At = { x: number; y: number };

/** What stands first in the sidebar, always. */
export const HOME = { id: "home", label: "Home", icon: "home" } as const;
export type ViewItem = Pick<NavItem, "id" | "label" | "icon"> | typeof HOME;

/** The menu a view shows on right-click: the Open menu's ways to open it,
 * then pin or unpin and moving it among the pinned; Home stays where it is and has the ways alone. `menu` is to be drawn
 * once, anywhere in the component that uses the hook. */
export function useNavMenu(pins: NavPins): { onMenu(event: MouseEvent, item: ViewItem): void; openMenu(at: At, item: ViewItem): void; menu: ReactNode } {
  const [at, setAt] = useState<(At & { item: ViewItem }) | null>(null);
  const close = () => setAt(null);
  let menu: ReactNode = null;
  if (at) {
    const index = pins.pinned.indexOf(at.item.id);
    const pinned = index >= 0;
    const id = at.item.id;
    menu = (
      <PointMenu
        x={at.x}
        y={at.y}
        label={`${at.item.label} options`}
        onClose={close}
        items={[
          ...openEntries(placeOfNav(id)),
          ...(id === "home" ? [] : ["divider" as const, pinned
            ? { label: "Unpin from the sidebar", icon: <Icon name="pin-off" className="size-4" />, onSelect: () => pins.unpin(id) }
            : { label: "Pin to the sidebar", icon: <Icon name="pin" className="size-4" />, onSelect: () => pins.pin(id) }]),
          ...(pinned && index > 0 ? [{ label: "Move up", icon: <Icon name="chevron-up" className="size-4" />, hint: editorKeys("Alt+↑"), onSelect: () => pins.move(id, -1) }] : []),
          ...(pinned && index < pins.pinned.length - 1 ? [{ label: "Move down", icon: <Icon name="chevron-down" className="size-4" />, hint: editorKeys("Alt+↓"), onSelect: () => pins.move(id, 1) }] : []),
        ]}
      />
    );
  }
  return {
    onMenu: (event, item) => {
      event.preventDefault();
      setAt({ x: event.clientX, y: event.clientY, item });
    },
    openMenu: (point, item) => setAt({ ...point, item }),
    menu,
  };
}
