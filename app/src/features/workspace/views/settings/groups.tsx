// What each group of Settings draws: its parts, one after the other. The index
// (places.ts) says which groups there are; this says how to draw them.

import { type ComponentType, type ReactNode, Suspense } from "react";

import { BoardsSettings } from "../../../boards/BoardsSettings";
import { BrowserSettings } from "../../../browser/BrowserSettings";
import { CalendarSettings } from "../../../calendar/CalendarSettings";
import { DiagramsSettings } from "../../../diagrams/DiagramsSettings";
import { TerminalSettings } from "../../../terminal/Settings";
import { ExtensionSettings } from "../../../extension/ExtensionSettings";
import { MeaningSettings } from "../../../meaning/MeaningSettings";
import { ShortcutSettings } from "../../../shortcuts/ShortcutSettings";
import { settingsSections } from "../../../../plugins/contributions";
import { usePluginOff } from "../../../../plugins/off";
import { PluginOffNote } from "../../../../plugins/OffView";
import { PluginsSettings } from "../../../../plugins/PluginsSettings";
import { usePluginsVersion } from "../../../../plugins/registry";
import { About } from "./About";
import { AgentSettings } from "./AgentSettings";
import { AIProviders } from "./AIProviders";
import { AdvancedSettings } from "./AdvancedSettings";
import { AppearanceSettings } from "./AppearanceSettings";
import { BackupSettings } from "./BackupSettings";
import { DesktopSettings } from "./DesktopSettings";
import { HomeSettings } from "./HomeSettings";
import type { GroupId } from "./index";
import { PageSettings } from "./PageSettings";
import { SafetySettings } from "./SafetySettings";
import { SidebarSettings } from "./SidebarSettings";
import { SlidesSettings } from "./SlidesSettings";
import { TemplateSettings } from "./TemplateSettings";
import { VaultSettings } from "./VaultSettings";
import { useSettingsView } from "./view";
import { Group } from "./parts";

/** The settings of a plugin: its section while the plugin is on. Not loaded, `fallback` keeps the rows on the page; without one
 * they are of no use yet, and only a search that finds them says how to turn it on. */
function PluginSection({ plugin, title, fallback: Fallback, off }: { plugin: string; title: string; fallback?: ComponentType; off: ReactNode }) {
  usePluginsVersion();
  const isOff = usePluginOff(plugin);
  const searching = useSettingsView().matching !== null;
  const Section = settingsSections().find((s) => s.plugin === plugin)?.render ?? Fallback;
  if (!Section && !searching) return null;
  // A plugin that is off says so, with the button that turns it on, in place of its rows.
  if (isOff || !Section)
    return (
      <Group title={title}>
        <div className="kasten-set-off">
          <PluginOffNote plugin={plugin}>{off}</PluginOffNote>
        </div>
      </Group>
    );
  return <Section />;
}

/** The settings of every other plugin that is on and has some. Each waits for its own code, not the whole page for it. */
function OtherPlugins() {
  usePluginsVersion();
  const drawnElsewhere = ["diagrams", "latex", "terminal", "browser"];
  return settingsSections()
    .filter((s) => !drawnElsewhere.includes(s.plugin))
    .map(({ plugin, render: Section }) => (
      <Suspense key={plugin} fallback={null}>
        <Section />
      </Suspense>
    ));
}

export const GROUP_VIEWS: Record<GroupId, ComponentType> = {
  appearance: AppearanceSettings,
  pages: () => (
    <>
      <PageSettings />
      <TemplateSettings />
    </>
  ),
  sidebar: () => (
    <>
      <SidebarSettings />
      <HomeSettings />
    </>
  ),
  slides: () => (
    <>
      <SlidesSettings />
      <BoardsSettings />
    </>
  ),
  calendar: CalendarSettings,
  ai: () => (
    <>
      <AIProviders />
      <MeaningSettings />
    </>
  ),
  agents: AgentSettings,
  shortcuts: ShortcutSettings,
  desktop: DesktopSettings,
  backup: BackupSettings,
  vault: VaultSettings,
  safety: SafetySettings,
  browser: () => (
    <>
      <BrowserSettings />
      <ExtensionSettings />
    </>
  ),
  plugins: () => (
    <>
      <PluginsSettings />
      <PluginSection
        plugin="diagrams"
        title="Diagrams"
        fallback={DiagramsSettings}
        off="Diagrams are off. Your diagram files stay in the vault and their pictures still show in pages, slides and whiteboards; turn on draw.io to draw and change them."
      />
      <PluginSection plugin="latex" title="LaTeX" off="LaTeX is off. Turn it on to write documents in it, with their PDF beside them." />
      <PluginSection plugin="terminal" title="Terminal" fallback={TerminalSettings} off="Terminals are off. Turn them on to run Claude Code, Codex or a shell beside your notes." />
      <OtherPlugins />
    </>
  ),
  advanced: AdvancedSettings,
  about: About,
};
