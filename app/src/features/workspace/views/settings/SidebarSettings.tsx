// Settings → Sidebar and Home: which views and sections the sidebar shows, in which
// order (the same lists as its own "Customize sidebar"), and what it lists.

import { ArrangeSidebar, resetSidebar, useUsualSidebar } from "../../../../shell/sidebar/ArrangeSidebar";
import { usePrefs } from "../../prefs";
import { Extra, Group, Row, Switch } from "./parts";

export function SidebarSettings() {
  const prefs = usePrefs();
  const usual = useUsualSidebar();
  return (
    <Group title="Sidebar">
      <Switch id="sidebar.cards" usual={false} checked={prefs.sidebarShowCards} onChange={(sidebarShowCards) => prefs.set({ sidebarShowCards })} />
      <Row id="sidebar.views" modified={!usual} onReset={resetSidebar} />
      <Extra>
        <ArrangeSidebar />
      </Extra>
    </Group>
  );
}
