// The foot of the sidebar: the vault's name with its menu, Help, and the
// button of "All views".

import { useRef, useState } from "react";

import { showBackup } from "../../features/backup/popover-state";
import { openNews } from "../../features/updates/news";
import { useUpdates } from "../../features/updates/store";
import { askToSwitchVault } from "../../features/vaults/switch";
import { useWorkspace } from "../../features/workspace/store";
import { openSettingsAt } from "../../features/workspace/views/settings/jump";
import { keyTitle } from "../../features/shortcuts/store";
import { exampleOpen } from "../../lib/example";
import { appInfo, inTauri } from "../../lib/api";
import { laterPart } from "../../lib/later";
import { said } from "../../lib/said";
import { useShell } from "../../lib/store";
import { BrandMark } from "../../ui/BrandMark";
import { IconButton } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { BackupState, useBackupSaid } from "../BackupState";
import { Menu, type MenuEntry } from "../Menu";
import { toggleSidebar } from "./shown";

const AllViews = laterPart(() => import("./AllViews").then((m) => m.AllViews));

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** The vault's name: how its backup stands, another vault, and Settings. */
function VaultMenu() {
  const client = useWorkspace((s) => s.client);
  const backup = useBackupSaid();
  const preview = client?.kind === "preview";
  const name = exampleOpen() ? "Example" : preview ? "Preview" : (client?.label ?? "KastenFlow");
  const items: MenuEntry[] = [
    ...(backup ? [{ label: backup.label, title: backup.detail || backup.label, icon: icon(backup.tone === "ok" ? "circle-check" : backup.tone === "off" ? "upload" : "alert"), onSelect: showBackup }, "divider" as const] : []),
    ...(inTauri() ? [{ label: "Switch vault…", icon: icon("folder"), onSelect: askToSwitchVault }] : []),
    { label: "Hide sidebar", icon: icon("sidebar"), command: "sidebar", onSelect: toggleSidebar },
    { label: "Settings", icon: icon("settings"), command: "settings", onSelect: () => openSettingsAt() },
  ];
  return (
    <Menu
      label={`${name}: vault, backup and settings`}
      align="left"
      wrapClass="side-vault"
      buttonClass="side-vault-button"
      items={items}
      header={preview ? <p className="side-menu-note">{`Your notes are kept ${client.kept === "memory" ? "until you reload" : "in this browser"}.`}</p> : undefined}
    >
      <BrandMark tile className="size-5" />
      <span className="side-vault-name">
        <span className="side-vault-title">{name}</span>
        <BackupState />
      </span>
      <Icon name="chevrons-up-down" className="size-3.5 shrink-0" />
    </Menu>
  );
}

/** Help, with a dot after an update until what is new was opened. */
function HelpMenu() {
  const news = useUpdates((s) => s.news !== undefined);
  const items: MenuEntry[] = [
    // The releases are known to the installed app only.
    ...(inTauri()
      ? [{ label: "What’s new", icon: icon("sparkle"), hint: news ? "New" : undefined, onSelect: () => void appInfo().then((info) => info?.releases && openNews(info), said("Could not open what is new")) }, "divider" as const]
      : []),
    { label: "Keyboard shortcuts", icon: icon("keyboard"), command: "shortcuts", onSelect: () => useShell.getState().setShortcuts(true) },
    { label: "Take the tour", icon: icon("map"), onSelect: () => void useWorkspace.getState().takeTour() },
  ];
  return (
    <Menu label={news ? "Help, with news" : "Help"} align="left" buttonClass="ui-icon-btn" items={items}>
      <Icon name="help" className="size-[17px]" />
      {news && <span className="side-news" aria-hidden="true" />}
    </Menu>
  );
}

export function SideFoot() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <div className="side-foot">
      <VaultMenu />
      <IconButton icon="sidebar" label="Hide sidebar" title={keyTitle("Hide sidebar", "sidebar")} className="side-hide" onClick={toggleSidebar} />
      <HelpMenu />
      <IconButton ref={button} icon="dashboard" label="All views" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)} />
      {open && <AllViews anchor={button} onClose={() => setOpen(false)} />}
    </div>
  );
}
