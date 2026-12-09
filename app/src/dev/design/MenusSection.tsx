import { useState } from "react";

import "../../features/pages/page/popups.css";
import { MenuItems } from "../../shell/MenuRows";
import type { MenuEntry } from "../../shell/menu-types";
import { Icon } from "../../ui/Icon";
import { Section } from "./Section";

const none = () => {};

export function MenusSection() {
  const [checked, setChecked] = useState(true);
  const items: MenuEntry[] = [
    { heading: "Plain" },
    { label: "Open", icon: <Icon name="page" className="size-4" />, onSelect: none },
    { label: "Duplicate", onSelect: none },
    "divider",
    { heading: "Checked" },
    { label: "Show backlinks", checked, onSelect: () => setChecked((was) => !was) },
    { label: "Show comments", checked: false, onSelect: none },
    "divider",
    { heading: "With hint keys" },
    { label: "Search", hint: "Ctrl+K", icon: <Icon name="search" className="size-4" />, onSelect: none },
    { label: "New note", hint: "Ctrl+N", onSelect: none },
    "divider",
    { heading: "Other rows" },
    { label: "Move to", icon: <Icon name="folder" className="size-4" />, submenu: [{ label: "Inbox", onSelect: none }, { label: "Projects", onSelect: none }] },
    "divider",
    { label: "Move to trash", icon: <Icon name="trash" className="size-4" />, danger: true, onSelect: none },
  ];
  return (
    <Section id="menus" title="Menus" note="The shared menu rows, as every menu draws them: plain, checked, hint keys, a submenu, danger and dividers.">
      <div className="design-row" style={{ alignItems: "flex-start" }}>
        <div role="menu" aria-label="Sample menu" className="design-menu kasten-popup kasten-shell-menu p-1">
          <MenuItems items={items} onPick={none} />
        </div>
        <p className="design-value" style={{ maxWidth: 280 }}>
          The menu rows have no disabled state yet: the row type has no such field, and this page adds none.        </p>
      </div>
    </Section>
  );
}
