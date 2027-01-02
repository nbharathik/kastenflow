// The views at the top of the sidebar: Home and the pinned ones in the
// person's order, whatever is open. One stop in the Tab order: the arrows go
// between them, and on down into the tree.

import { useEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent } from "react";

import { useBrowserOn } from "../../features/browser/prefs";
import { journalOf } from "../../features/journal/day-path";
import { isHomePlace } from "../../features/workspace/home-page";
import { howFrom, useWorkspace } from "../../features/workspace/store";
import { useFlip } from "../../lib/flip";
import { usePluginsVersion } from "../../plugins/registry";
import { Icon } from "../../ui/Icon";
import { focusIsLost } from "../../ui/place";
import { sidebarNav } from "../nav";
import { useNavPins } from "../nav-pins";
import { HOME, openView, useActive, useNavMenu, type ViewItem } from "../NavRow";
import { countWords, useViewCounts } from "./view-counts";
import { dragView, takesViews } from "./view-drag";

/** The view in the focused tab, as the list names it: a journal page is the journal, and a project's journal is in no list. */
const openNow = ({ place, notes }: ReturnType<typeof useWorkspace.getState>): string => {
  const { view, path } = place;
  if (isHomePlace(notes, place)) return "home";
  return view === "page" && path?.startsWith("journal/") ? "journal" : view === "journal" && journalOf(path) !== null ? "" : view === "web" ? "browser" : view;
};

interface RowProps {
  item: ViewItem;
  count?: number;
  /** The one Tab goes to. */
  stop: boolean;
  onMenu: (event: MouseEvent) => void;
}

function ViewRow({ item, count = 0, stop, onMenu }: RowProps) {
  const active = useActive(item.id);
  return (
    <button
      type="button"
      tabIndex={stop ? 0 : -1}
      aria-current={active ? "page" : undefined}
      aria-description={count > 0 ? countWords(item.id, count) : undefined}
      data-nav-main=""
      data-view={item.id}
      data-pinned={item.id === "home" ? undefined : ""}
      data-flip={item.id}
      draggable={item.id !== "home"}
      onDragStart={(event) => dragView(event, item.id)}
      onClick={(event) => openView(item.id, howFrom(event))}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        openView(item.id, "tab");
      }}
      onContextMenu={onMenu}
      className="side-view"
    >
      <Icon name={item.icon} className="size-4" />
      <span className="side-view-name">{item.label}</span>
      {count > 0 && (
        <span className="side-count" aria-hidden="true">
          {count.toLocaleString()}
        </span>
      )}
    </button>
  );
}

export function ViewList({ onBelow }: { onBelow: () => void }) {
  // Lists the Browser once it is turned on, and the rows plugins add while they are on.
  useBrowserOn();
  usePluginsVersion();
  const pins = useNavPins();
  const { onMenu, menu } = useNavMenu(pins);
  const open = useWorkspace(openNow);
  const { counts } = useViewCounts();
  const shown = sidebarNav(pins.pinned);
  const [last, setLast] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const takes = useMemo(() => takesViews(() => line.current), []);
  useFlip(box, shown.map((item) => item.id).join(" "));

  const ids = ["home", ...shown.map((item) => item.id)];
  const stop = [last, open].find((id) => id !== null && ids.includes(id)) ?? "home";
  // The view that had the keys was unpinned: the one that took its place has them.
  const names = ids.join(" ");
  const before = useRef(names);
  useEffect(() => {
    const at = before.current.split(" ").indexOf(last ?? "");
    before.current = names;
    if (at < 0 || names.split(" ").includes(last!) || !focusIsLost()) return;
    const views = box.current?.querySelectorAll<HTMLElement>("[data-nav-main]");
    views?.[Math.min(at, views.length - 1)]?.focus();
  }, [names, last]);
  const onFocus = (event: FocusEvent) => {
    // The menu of a view is drawn elsewhere, but what happens in it comes by here too.
    const { view } = (event.target as HTMLElement).dataset;
    if (view) setLast(view);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const at = ids.indexOf((event.target as HTMLElement).dataset.view ?? "");
    const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const to = event.key === "Home" ? 0 : event.key === "End" ? ids.length - 1 : step ? at + step : null;
    if (at < 0 || to === null || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    // Alt moves the view itself; the focus goes along, as its button is the same one.
    if (event.altKey) return void (step && pins.pinned.includes(ids[at]! as never) && pins.move(ids[at]!, step));
    if (to >= ids.length) return onBelow();
    box.current?.querySelectorAll<HTMLElement>("[data-nav-main]")[Math.max(0, to)]?.focus();
  };

  return (
    <div ref={box} role="group" aria-label="Views" className="side-views" onKeyDown={onKeyDown} onFocus={onFocus} {...takes}>
      <ViewRow item={HOME} stop={stop === "home"} onMenu={(event) => onMenu(event, HOME)} />
      {shown.map((item) => (
        <ViewRow key={item.id} item={item} count={counts[item.id]} stop={stop === item.id} onMenu={(event) => onMenu(event, item)} />
      ))}
      <div ref={line} className="side-line" aria-hidden="true" hidden />
      {menu}
    </div>
  );
}
