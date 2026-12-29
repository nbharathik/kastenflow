import { useState } from "react";

import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { PanelGroup, PanelRow, PanelTabs, SidePanel } from "../../ui/SidePanel";
import { Section } from "./Section";

const TABS = [
  { value: "project", label: "Project", icon: "project" },
  { value: "details", label: "Details", icon: "info" },
  { value: "history", label: "History", icon: "history" },
  { value: "comments", label: "Comments", icon: "chat", count: 3 },
] as const;

const PAGES = ["Reading notes", "A page with a title so long that no panel at the side could ever show the whole of it", "Budget"];

function Example({ width }: { width: number }) {
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("details");
  return (
    <SidePanel label={`Panel, ${width} px`} style={{ width, height: 360 }} onClose={() => {}} tabs={<PanelTabs label={`Panel tabs, ${width} px`} value={tab} tabs={TABS} onChange={setTab} />}>
      <PanelGroup name="design-links" title="Links" count={PAGES.length} actions={<IconButton icon="search" size="sm" label="Find a link" />} menu={[{ label: "Link all", onSelect: () => {} }]}>
        <ul>
          {PAGES.map((page) => (
            <PanelRow as="li" key={page}>
              <Icon name="page" className="size-4 text-muted" />
              <span className="min-w-0 truncate">{page}</span>
              <span className="ui-side-row-acts">
                <IconButton icon="close" size="sm" label={`Remove ${page}`} />
              </span>
            </PanelRow>
          ))}
        </ul>
      </PanelGroup>
      <PanelGroup name="design-about" title="About" summary="312 words, 2 min" startFolded>
        <PanelRow>Words 312</PanelRow>
      </PanelGroup>
    </SidePanel>
  );
}

export function SideSection() {
  return (
    <Section id="side" title="Panels at the side" note="SidePanel with PanelTabs or a title, PanelGroup and PanelRow: a page's details, a project's panel, a page at the side.">
      <div className="design-row" style={{ alignItems: "flex-start" }}>
        <Example width={340} />
        <Example width={250} />
        <SidePanel label="Panel with a title" title="A panel with a title" style={{ width: 280, height: 360 }} actions={<IconButton icon="expand" size="sm" label="Open as full page" />} onClose={() => {}}>
          <PanelRow as="button">A row that is a button</PanelRow>
          <PanelRow>A row that is not</PanelRow>
        </SidePanel>
      </div>
    </Section>
  );
}
