// The sidebar's one button, the first thing at the window's top left. It
// stands in the sidebar's own top row, and in the row of tabs while the
// sidebar is away: at the same spot, so that a second press undoes the first.

import { keyTitle } from "../features/shortcuts/store";
import { IconButton } from "../ui/Button";
import { toggleSidebar, useSidebarAsked, useSidebarShown } from "./sidebar/shown";

const SidebarButton = ({ label }: { label: string }) => <IconButton icon="sidebar" label={label} title={keyTitle(label, "sidebar")} aria-controls="sidebar" className="side-button" onClick={toggleSidebar} />;

/** In the sidebar. */
export function HideSidebar() {
  const shown = useSidebarShown();
  const asked = useSidebarAsked();
  // Else it only came out at the window's edge.
  return <SidebarButton label={shown || asked ? "Hide sidebar" : "Keep sidebar open"} />;
}

/** In the row of tabs, while the sidebar is away. */
export function ShowSidebar() {
  return useSidebarShown() ? null : <SidebarButton label="Show sidebar" />;
}
