import { keyTitle } from "../features/shortcuts/store";
import { IconButton } from "../ui/Button";
import { toggleSidebar, useSidebarShown } from "./sidebar/shown";

/** The button that brings the sidebar back, while it is hidden. */
export function ShowSidebar() {
  return useSidebarShown() ? null : <IconButton icon="sidebar" label="Show sidebar" title={keyTitle("Show sidebar", "sidebar")} aria-controls="sidebar" onClick={toggleSidebar} />;
}
