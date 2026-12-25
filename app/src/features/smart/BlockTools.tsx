import { useState } from "react";

import { Menu, type MenuEntry } from "../../shell/Menu";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { SettingsButton } from "./SettingsPanel";
import type { Settings } from "./use-settings";
import type { SmartSide } from "./use-smart-side";

interface Props {
  title: string;
  settings: Settings;
  /** The page runs here, so it can be loaded again. */
  running: boolean;
  onReload(): void;
  /** Opens the page itself, on one of its sides. */
  onOpen(side: SmartSide): void;
  onImprove(): void;
  onFix(): void;
}

/**
 * What can be done with a smart block, in a small row over its top right
 * corner: it shows while the pointer or the keyboard is in the block, above
 * the page and not over it, so nothing the page has there is covered.
 */
export function BlockTools({ title, settings, running, onReload, onOpen, onImprove, onFix }: Props) {
  const [held, setHeld] = useState(false);
  const icon = (name: Parameters<typeof Icon>[0]["name"]) => <Icon name={name} className="size-4" />;
  const more: MenuEntry[] = [
    { label: "Edit code", icon: icon("code"), onSelect: () => onOpen("code") },
    { label: "Show its notes", icon: icon("page"), onSelect: () => onOpen("notes") },
    { label: "History of its code", icon: icon("history"), onSelect: () => onOpen("history") },
    "divider",
    { label: "Improve its layout with AI", icon: icon("layout"), onSelect: onImprove },
    { label: "Fix its errors with AI", icon: icon("wand"), onSelect: onFix },
  ];
  return (
    <div className="kasten-smart-tools" role="toolbar" aria-label={title} data-held={held || undefined}>
      {settings.list.length > 0 && <SettingsButton settings={settings} label="Settings" onOpen={setHeld} />}
      <IconButton icon="arrow-up-right" label="Open" title={`Open “${title}”`} size="sm" onClick={() => onOpen("smart")} />
      {running && <IconButton icon="refresh" label="Reload" size="sm" onClick={onReload} />}
      <Menu label="More" buttonClass="ui-icon-btn is-sm" items={more}>
        <Icon name="more" className="size-[15px]" />
      </Menu>
    </div>
  );
}
