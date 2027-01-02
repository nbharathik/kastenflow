// The foot of the sidebar: the vault's name with how its backup stands, "All
// views", and Settings in the corner. What is new, the keys and the tour are
// in Settings.

import { useRef, useState } from "react";

import { showBackup } from "../../features/backup/popover-state";
import { useUpdates } from "../../features/updates/store";
import { baseName } from "../../features/vaults/paths";
import { askToSwitchVault } from "../../features/vaults/switch";
import { useWorkspace } from "../../features/workspace/store";
import { openSettingsAt } from "../../features/workspace/views/settings/jump";
import { keyTitle } from "../../features/shortcuts/store";
import { exampleOpen } from "../../lib/example";
import { inTauri } from "../../lib/api";
import { laterPart } from "../../lib/later";
import { BrandMark } from "../../ui/BrandMark";
import { IconButton } from "../../ui/Button";
import { Icon, type IconName } from "../../ui/Icon";
import { BackupState, useBackupSaid } from "../BackupState";
import { Menu, type MenuEntry } from "../Menu";
import { findNav, type NavId } from "../nav";
import { useNavPins } from "../nav-pins";
import { countWords, useViewCounts } from "./view-counts";

const AllViews = laterPart(() => import("./AllViews").then((m) => m.AllViews));

const icon = (name: IconName) => <Icon name={name} className="size-4" />;

/** The vault's name, and what can be done with the vault: see its backup, open another. */
function Vault() {
  const client = useWorkspace((s) => s.client);
  const backup = useBackupSaid();
  const preview = client?.kind === "preview";
  // By its folder: of the whole path only the start would show, which says nothing. Settings has it all.
  const name = exampleOpen() ? "Example" : preview ? "Preview" : client ? baseName(client.label) : "KastenFlow";
  const items: MenuEntry[] = [
    ...(backup ? [{ label: backup.label, title: backup.detail || backup.label, icon: icon(backup.tone === "ok" ? "circle-check" : backup.tone === "off" ? "upload" : "alert"), onSelect: showBackup }] : []),
    ...(backup && inTauri() ? ["divider" as const] : []),
    ...(inTauri() ? [{ label: "Switch vault…", icon: icon("folder"), onSelect: askToSwitchVault }] : []),
  ];
  const face = (
    <>
      <BrandMark tile className="size-5" />
      <span className="side-vault-name">
        <span className="side-vault-title">{name}</span>
        {preview ? <span className="side-backup">{client.kept === "memory" ? "Kept until you reload" : "Kept in this browser"}</span> : <BackupState />}
      </span>
    </>
  );
  if (items.length === 0)
    return (
      <div className="side-vault">
        <div className="side-vault-button is-plain">{face}</div>
      </div>
    );
  return (
    <Menu label={`${name}: vault and backup`} align="left" wrapClass="side-vault" buttonClass="side-vault-button" items={items}>
      {face}
      <Icon name="chevrons-up-down" className="size-3.5 shrink-0" />
    </Menu>
  );
}

/** Every view there is, over its button, which has a dot while something waits in a view that is not in the sidebar. */
function ViewsButton() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const { pinned } = useNavPins();
  const { counts, waiting } = useViewCounts();
  const away = [...waiting].filter((id) => !pinned.includes(id as NavId));
  return (
    <>
      <IconButton
        ref={button}
        icon="dashboard"
        label="All views"
        badge={away.length > 0 ? DOT : null}
        aria-description={away.map((id) => `${findNav(id as never)?.label}: ${countWords(id, counts[id] ?? 0)}`).join(", ") || undefined}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      />
      {open && <AllViews anchor={button} onClose={() => setOpen(false)} />}
    </>
  );
}

const DOT = { kind: "dot" } as const;

/** Settings, with a dot after an update until what is new was opened: that is in its About. */
function SettingsButton() {
  const news = useUpdates((s) => s.news !== undefined);
  return <IconButton icon="settings" label="Settings" title={keyTitle("Settings", "settings")} badge={news ? DOT : null} aria-description={news ? "What is new is in About" : undefined} aria-haspopup="dialog" onClick={() => openSettingsAt()} />;
}

export function SideFoot() {
  return (
    <div className="side-foot">
      <Vault />
      <ViewsButton />
      <SettingsButton />
    </div>
  );
}
