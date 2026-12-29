// The "+" at the end of a pane's tabs. A plain click makes a Home tab (in
// the pane to the right when "New tabs open to the right" is on), or another
// browser tab when the tab in front is one; the small arrow beside it and a
// right-click show the other ways to start one, and the tab sets.

import { useRef, useState } from "react";

import { startNewBoard } from "../features/boards/store";
import { onBrowserTab, openWebTab } from "../features/browser/commands";
import { keyTitle } from "../features/shortcuts/store";
import { newItems } from "../plugins/contributions";
import { smartAvailable } from "../features/smart/availability";
import { startNewDeck } from "../features/slides/store";
import { usePrefs } from "../features/workspace/prefs";
import { useWorkspace } from "../features/workspace/store";
import type { Pane } from "../features/workspace/tabs";
import { Icon } from "../ui/Icon";
import type { MenuEntry } from "./Menu";
import { availableNav } from "./nav";
import { PointMenu } from "./PointMenu";
import { openHome, useTabSetsOpen } from "./tab-actions";
import { TabSets } from "./TabSets";

const icon = (name: Parameters<typeof Icon>[0]["name"]) => <Icon name={name} className="size-4" />;

/** What the "+" menu offers: pages and journal days in a new tab or to the
 * right, the Slides view, a new deck or whiteboard, the Graph, the tab sets,
 * and the switch that sends a plain "+" to the right. */
export function newTabItems(pane: string): MenuEntry[] {
  const ws = useWorkspace.getState();
  const prefs = usePrefs.getState();
  return [
    { label: "New page", icon: icon("compose"), command: "new-page", onSelect: () => ws.newPage({}, "tab") },
    { label: "New page to the right", icon: icon("split"), onSelect: () => ws.newPage({}, "right") },
    "divider",
    { label: "Today's journal", icon: icon("journal"), onSelect: () => void ws.openJournal(undefined, "tab") },
    { label: "Journal to the right", icon: icon("split"), onSelect: () => void ws.openJournal(undefined, "right") },
    "divider",
    { label: "Slides", icon: icon("present"), command: "slides", onSelect: () => ws.go({ view: "slides" }, "tab") },
    { label: "New deck", icon: icon("present"), command: "new-deck", onSelect: () => startNewDeck(null, "tab") },
    { label: "New whiteboard", icon: icon("board"), command: "new-board", onSelect: () => startNewBoard(null, "tab") },
    // Only while smart pages are on (Settings → Plugins).
    ...(smartAvailable() ? [{ label: "New smart page", icon: icon("code"), onSelect: () => void import("../features/smart/author/starter-picker").then((m) => m.chooseStarter()) }] : []),
    // Views that are not there yet stay off the menu (the registry says which are).
    ...(availableNav().some((item) => item.id === "graph") ? [{ label: "Graph", icon: icon("graph"), command: "graph", onSelect: () => ws.go({ view: "graph" }, "tab") }] : []),
    ...(availableNav().some((item) => item.id === "browser") ? [{ label: "Browser", icon: icon("globe"), command: "browser", onSelect: () => ws.go({ view: "web" }, "tab") }] : []),
    // What plugins start, after the app's own.
    ...newItems().map((item) => ({ label: item.label, icon: icon(item.icon), onSelect: item.run })),
    "divider",
    { label: "Tab sets and earlier tabs…", icon: icon("layers"), command: "tab-sets", onSelect: () => useTabSetsOpen.setState({ pane }) },
    { label: "New tabs open to the right", checked: prefs.plusOpensRight, onSelect: () => prefs.set({ plusOpensRight: !prefs.plusOpensRight }) },
  ];
}

export function NewTabButton({ pane }: { pane: Pane }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="New tab"
        title={keyTitle("New tab", "new-tab")}
        className="kasten-tab-new"
        onClick={() => {
          // Beside a browser tab, the "+" makes another browser tab, as Ctrl+T does.
          if (onBrowserTab()) openWebTab();
          else openHome(usePrefs.getState().plusOpensRight);
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          setMenu({ x: event.clientX, y: event.clientY });
        }}
      >
        <Icon name="plus" className="size-4" />
      </button>
      <button
        ref={more}
        type="button"
        aria-label="More ways to start a tab"
        title="More ways to start a tab"
        aria-haspopup="menu"
        aria-expanded={menu !== null}
        className="kasten-tab-new-more"
        onClick={() => {
          const box = more.current?.getBoundingClientRect();
          setMenu(menu ? null : { x: box?.left ?? 0, y: (box?.bottom ?? 0) + 4 });
        }}
      >
        <Icon name="chevron-down" className="size-3" />
      </button>
      {menu && <PointMenu x={menu.x} y={menu.y} label="New tab" items={newTabItems(pane.id)} anchor={more} onClose={() => setMenu(null)} />}
      <TabSets pane={pane} anchor={more} />
    </>
  );
}
