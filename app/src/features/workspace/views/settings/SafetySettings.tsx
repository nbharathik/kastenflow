// Settings → Privacy and safety: what leaves this computer, the history that
// brings earlier versions back, and how the vault stands.

import { useEffect, useMemo } from "react";

import { inTauri } from "../../../../lib/api";
import { Icon } from "../../../../ui/Icon";
import { useVaultConfig } from "../../../backup/use-vault-config";
import { useBrowserPrefs } from "../../../browser/prefs";
import { useCalendars } from "../../../calendar/external/store";
import { useChat } from "../../../chat/store";
import { HealthSettings } from "../../../health/HealthSettings";
import { OldTextRow } from "../../../search/old/OldTextRow";
import { loadUpdates } from "../../../updates/prefs";
import { useVaultStatus } from "../../status";
import { VaultSafety } from "../VaultSafety";
import { Block, Extra, Group } from "./parts";
import { SAFETY_ROW } from "./VaultSettings";
import { useSettingsView } from "./view";

interface Way {
  /** The setting that turns it on, or its row in Settings. */
  row: string;
  name: string;
  what: string;
  /** What it is set to now, when something is on; null while it is off. */
  on: string | null;
}

/** Everything a person can turn on that sends something from this computer, and whether it is on. */
function useWays(): Way[] {
  const providers = useChat((s) => s.providers);
  const status = useVaultStatus((s) => s.status);
  const calendars = useCalendars();
  const browser = useBrowserPrefs((s) => s.enabled);
  const { config } = useVaultConfig();
  useEffect(() => {
    if (useChat.getState().providers === null) void useChat.getState().loadProviders();
  }, []);
  return useMemo(() => {
    const names = providers?.map((p) => p.name).join(", ") ?? "";
    const meaning = config?.ai?.embeddings?.provider ?? null;
    return [
      { row: "ai.providers", name: "AI", what: "What you ask, and the notes that go with it, to the provider the chat uses.", on: names || null },
      { row: "search.provider", name: "Search by meaning", what: "The text of your notes, to the provider you choose.", on: meaning },
      { row: "backup.setup", name: "Backup", what: "Your vault with its history, to the place you choose.", on: status?.remote || status?.backupFolder ? "On" : null },
      { row: "calendar.feeds", name: "Subscribed calendars", what: "A question for new events, to the calendar's address. None of your notes.", on: calendars?.length ? `${calendars.length} on` : null },
      { row: "browser.enabled", name: "Browser", what: "What any browser sends to the sites you open.", on: browser ? "On" : null },
      { row: "about.autoCheck", name: "Checking for updates", what: "A question to GitHub, once a day. Nothing about you or your notes.", on: loadUpdates().auto ? "On" : null },
    ];
  }, [providers, status, calendars, browser, config]);
}

function WhatLeaves() {
  const view = useSettingsView();
  const ways = useWays();
  return (
    <ul className="kasten-set-ways">
      {ways.map((way) => (
        <li key={way.row}>
          <button type="button" className="kasten-set-way" onClick={() => view.open(way.row)}>
            <span className="kasten-set-hit-text">
              <span className="kasten-set-name">{way.name}</span>
              <span className="kasten-set-detail">{way.what}</span>
            </span>
            <span className="kasten-set-way-on" data-on={way.on !== null}>
              {way.on ?? "Off"}
            </span>
            <Icon name="chevron" className="size-3.5 text-muted" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function SafetySettings() {
  return (
    <>
      <Group title="What leaves this computer" sub>
        <Block id="safety.out">
          <p className="kasten-set-ways-lead">Your notes stay in your vault folder on this computer. They leave it only through what you turn on here.</p>
          <WhatLeaves />
        </Block>
        {inTauri() && (
          <Extra>
            <p className="kasten-set-quiet">Saving a web page or a video asks its site for it, and turning on a plugin may download it.</p>
          </Extra>
        )}
      </Group>
      <Group title="History" sub>
        <VaultSafety Row={SAFETY_ROW} part="history" />
        <OldTextRow />
      </Group>
      <HealthSettings />
    </>
  );
}
