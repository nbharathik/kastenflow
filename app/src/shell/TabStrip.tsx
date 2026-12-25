// A pane's tabs. They switch on the press, as a browser's do; a middle click
// or × closes one, dragging puts it elsewhere (tab-drag.ts), a right-click
// shows the rest. The right-most pane's row ends with the window's own
// actions.

import "./tabs.css";

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { keyTitle } from "../features/shortcuts/store";
import { usePrefs } from "../features/workspace/prefs";
import { hasOwnWindow, openInOwnWindow } from "../features/workspace/own-window";
import { useTypedTitle } from "../features/workspace/page/typed-title";
import { useWorkspace } from "../features/workspace/store";
import { stepOf } from "../features/workspace/tab-moves";
import { activeTab, type Pane, type Place, type Tab } from "../features/workspace/tabs";
import { useFlip } from "../lib/flip";
import { viewById } from "../plugins/contributions";
import { usePluginsVersion } from "../plugins/registry";
import { Icon } from "../ui/Icon";
import { IconOrEmoji } from "../ui/IconOrEmoji";
import { usePress } from "../ui/press";
import { AutonomousMark } from "./AutonomousMark";
import { GlobalActions } from "./GlobalActions";
import type { MenuEntry } from "./menu-types";
import { NewTabButton } from "./NewTab";
import { PointMenu } from "./PointMenu";
import { ShowSidebar } from "./ShowSidebar";
import { isDeckPlace } from "./sidebar/shown";
import { Trouble } from "./StatusAway";
import { useScrollEdges } from "./scroll-edges";
import { moveTabBy, openHome, sendTabAcross } from "./tab-actions";
import { isSettling, pressTab } from "./tab-drag";
import { useTabFace, type TabFace } from "./tab-face";
import { TabSets } from "./TabSets";

interface MenuAt {
  tab: Tab;
  x: number;
  y: number;
}

/** Whether the one tab of the only pane is left out (Settings). What stands at the end of its row then stands in the row below. */
export const useTabsHidden = (): boolean => {
  const single = useWorkspace((s) => s.layout.panes.length === 1 && s.layout.panes[0]!.tabs.length === 1);
  return usePrefs((s) => s.hideOneTab) && single;
};

/** `first`: the pane at the left, whose row holds what the window has to say while a deck leaves no other row for it. */
export function TabStrip({ pane, first = false, actions = false }: { pane: Pane; first?: boolean; actions?: boolean }) {
  const alone = first && isDeckPlace(activeTab(pane).place);
  const inUse = useWorkspace((s) => s.layout.focus === pane.id);
  const faceOf = useTabFace();
  // A plugin that arrives names its own tabs.
  usePluginsVersion();
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const ws = useWorkspace.getState();
  const row = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const edges = useScrollEdges(list, pane.tabs.length);
  const clipped = edges.start || edges.end;
  const order = pane.tabs.map((t) => t.id).join(" ");
  useFlip(row, order, isSettling());

  // The tab shown is kept in view as it changes, however many there are, and as the row gets narrower.
  useEffect(() => {
    const row = list.current;
    const show = () => row?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    show();
    if (!row || typeof ResizeObserver !== "function") return;
    let width = row.clientWidth;
    const watch = new ResizeObserver(() => {
      if (row.clientWidth < width) show();
      width = row.clientWidth;
    });
    watch.observe(row);
    return () => watch.disconnect();
  }, [pane.active, pane.tabs.length, clipped]);

  // The keyboard stays in the row when the tab it was on is closed or moved with a key, and goes along to the tab shown next (Ctrl+Tab).
  const held = useRef(false);
  useLayoutEffect(() => {
    if (!held.current && !list.current?.contains(document.activeElement)) return;
    held.current = false;
    list.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [order, pane.active]);

  const press = usePress<string>((id) => ws.selectTab(pane.id, id));

  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const count = pane.tabs.length;
    if (event.key === "Delete") {
      event.preventDefault();
      held.current = true;
      ws.closeTab(pane.id, pane.tabs[index]!.id);
      return;
    }
    // Arrows, Home and End go to another tab and show it.
    const to = event.key === "ArrowRight" ? (index + 1) % count : event.key === "ArrowLeft" ? (index + count - 1) % count : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : -1;
    if (to < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    held.current = to !== index;
    ws.selectTab(pane.id, pane.tabs[to]!.id);
  };

  return (
    // A press on a tab leaves a text box that is open on a slide as it is, for when its tab comes back.
    <div ref={row} className="kasten-tabs" data-pane={pane.id} data-ks-keep-focus="">
      {alone && <ShowSidebar />}
      <div
        ref={list}
        role="tablist"
        aria-label="Tabs"
        className={`kasten-tab-list ${clipped ? "is-clipped" : ""}${edges.start ? " is-clipped-start" : ""}${edges.end ? " is-clipped-end" : ""}`}
        onWheel={(event) => {
          if (event.currentTarget.scrollWidth > event.currentTarget.clientWidth && Math.abs(event.deltaY) > Math.abs(event.deltaX)) event.currentTarget.scrollLeft += event.deltaY;
        }}
      >
        {pane.tabs.map((tab, index) => {
          const face = faceOf(tab.place);
          const active = tab.id === pane.active;
          const on = press(tab.id);
          return (
            <div
              key={tab.id}
              role="presentation"
              data-flip={tab.id}
              data-tab={tab.id}
              data-ahead={tab.place.path}
              data-pinned={tab.pinned ? "" : undefined}
              className={`kasten-tab${active ? " is-active" : ""}${inUse ? " is-in-use" : ""}${tab.pinned ? " is-pinned" : ""}`}
              // The focus stays where it was, and goes into the page that is shown.
              onMouseDown={(event) => {
                event.preventDefault();
                if (event.button === 1) ws.closeTab(pane.id, tab.id);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setMenu({ tab, x: event.clientX, y: event.clientY });
              }}
            >
              <button
                type="button"
                role="tab"
                aria-selected={active}
                aria-keyshortcuts={tab.pinned ? undefined : "Delete"}
                title={face.where ? `${face.title} · ${face.where}` : face.title}
                tabIndex={active ? 0 : -1}
                className="kasten-tab-face"
                onPointerDown={(event) => {
                  on.onPointerDown(event);
                  pressTab(event, pane.id, tab.id);
                }}
                onClick={on.onClick}
                onKeyDown={(event) => onKeyDown(event, index)}
              >
                <Face face={face} pinned={tab.pinned} path={tab.place.view === "page" ? tab.place.path : undefined} />
                <PluginMark place={tab.place} />
              </button>
              {!tab.pinned && (
                // For the pointer. With the keyboard: Delete on the tab, its menu, or the key for closing.
                <button type="button" tabIndex={-1} aria-hidden="true" title={keyTitle("Close tab", "close-tab")} className="kasten-tab-close" onClick={() => ws.closeTab(pane.id, tab.id)}>
                  <Icon name="close" className="size-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>
      {/* Outside the scrolling tabs, so it stays in reach however many there are. */}
      <div className="kasten-tab-more" data-flip="+">
        <NewTabButton />
      </div>
      <div aria-hidden="true" className="min-w-2 flex-1 self-stretch" onDoubleClick={() => openHome()} />
      {alone && <AutonomousMark />}
      {alone && <Trouble />}
      <TabSets pane={pane} />
      {actions && <GlobalActions />}
      {menu && <TabMenu pane={pane} at={menu} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** What a plugin's view says about how it stands, beside its name. */
function PluginMark({ place }: { place: Place }) {
  const Mark = place.view.startsWith("plugin:") ? viewById(place.view)?.mark : undefined;
  return Mark ? <Mark place={place} /> : null;
}

function Face({ face, pinned, path }: { face: TabFace; pinned: boolean; path?: string }) {
  // A title being typed shows here at once.
  const title = useTypedTitle(path) ?? face.title;
  return (
    <>
      <span aria-hidden="true" className="kasten-tab-icon">
        <IconOrEmoji icon={face.icon} />
      </span>
      {pinned ? (
        <span className="sr-only">{title}</span>
      ) : (
        // Its width is that of the strong text, so choosing a tab moves nothing.
        <span className="kasten-tab-title" data-title={title}>
          <span>{title}</span>
        </span>
      )}
    </>
  );
}

/** The tab's menu: kept inside the window, over a browser tab's page, with the arrow keys. */
function TabMenu({ pane, at, onClose }: { pane: Pane; at: MenuAt; onClose: () => void }) {
  const ws = useWorkspace.getState();
  const { layout } = ws;
  const { tab } = at;
  const items: MenuEntry[] = [
    { label: tab.pinned ? "Unpin tab" : "Pin tab", command: "pin-tab", onSelect: () => ws.togglePin(pane.id, tab.id) },
    { label: "Open in split view", command: "split", onSelect: () => ws.splitRight(tab.place) },
    ...(hasOwnWindow(tab.place.path) ? [{ label: "Open in its own window", command: "own-window", onSelect: () => void openInOwnWindow(tab.place.path!) }] : []),
    ...(tab.place.view === "page" && tab.place.path ? [{ label: "Open in side stack", command: "stack-page", onSelect: () => ws.openInStack(tab.place.path!) }] : []),
    "divider",
    { label: "Move tab left", command: "tab-left", disabled: stepOf(pane, tab.id, -1) === null, onSelect: () => moveTabBy(pane, tab.id, -1) },
    { label: "Move tab right", command: "tab-right", disabled: stepOf(pane, tab.id, 1) === null, onSelect: () => moveTabBy(pane, tab.id, 1) },
    { label: "Move tab to the other pane", command: "tab-across", disabled: layout.panes.length === 1 && pane.tabs.length === 1, onSelect: () => sendTabAcross(pane, tab.id) },
    "divider",
    { label: "Close tab", command: "close-tab", disabled: tab.pinned, onSelect: () => ws.closeTab(pane.id, tab.id) },
    { label: "Close other tabs", disabled: !pane.tabs.some((t) => t.id !== tab.id && !t.pinned), onSelect: () => pane.tabs.filter((t) => t.id !== tab.id && !t.pinned).forEach((t) => ws.closeTab(pane.id, t.id)) },
    ...(pane.tabs.findIndex((t) => t.id === tab.id) < pane.tabs.length - 1 ? [{ label: "Close tabs to the right", onSelect: () => ws.closeRight(pane.id, tab.id) }] : []),
    ...(layout.panes.length > 1 ? [{ label: "Close pane", command: "close-pane", onSelect: () => ws.closePane(pane.id) }] : []),
  ];
  return <PointMenu x={at.x} y={at.y} label="Tab options" items={items} onClose={onClose} />;
}
