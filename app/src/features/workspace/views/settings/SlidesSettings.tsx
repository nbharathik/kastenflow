// Settings → Slides and whiteboards → Slides: what the editor corrects as
// words are typed on a slide (the same choices as its own menu), and where a
// link from a deck's assistant opens.

import { useSyncExternalStore } from "react";

import { setTextPrefs, subscribeTextPrefs, textPrefs, type TextPrefs } from "@kasten-slides/react/text-prefs";

import { PANEL_DEFAULTS, usePanelPrefs, type AssistantLinks } from "../../../chat/panel-prefs";
import { usePrefs } from "../../prefs";
import { Group, resetOf, Row, Switch } from "./parts";

const TYPED: readonly (keyof TextPrefs)[] = ["autoLists", "autoLinks", "autocorrect", "smartQuotes"];

const LINKS: { id: AssistantLinks; label: string }[] = [
  { id: "beside", label: "Beside the deck" },
  { id: "tab", label: "In a new tab" },
  { id: "here", label: "In the deck’s tab" },
];

export function SlidesSettings() {
  const typed = useSyncExternalStore(subscribeTextPrefs, textPrefs);
  const chat = usePanelPrefs();
  const hideSidebar = usePrefs((s) => s.hideSidebarInDecks);
  return (
    <Group title="Slides" sub>
      <Switch id="slides.sidebar" usual checked={hideSidebar} onChange={(hideSidebarInDecks) => usePrefs.getState().set({ hideSidebarInDecks })} />
      {TYPED.map((key) => (
        <Switch key={key} id={`slides.${key}`} usual checked={typed[key]} onChange={(on) => setTextPrefs({ [key]: on })} />
      ))}
      <Row id="ai.assistantLinks" {...resetOf(chat.assistantLinks, PANEL_DEFAULTS.assistantLinks, (assistantLinks) => chat.set({ assistantLinks }))}>
        <select aria-label="Links from the assistant open" value={chat.assistantLinks} onChange={(event) => chat.set({ assistantLinks: event.target.value as AssistantLinks })} className="ui-field kasten-set-select">
          {LINKS.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </Row>
    </Group>
  );
}
