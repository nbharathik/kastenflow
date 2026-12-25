// The views at the top of the sidebar: Home, the pinned ones in the person's
// order, and any other that is open or in which something waits. One stop in
// the Tab order: the arrows go between them, and on down into the tree.

import { useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import { useBrowserOn } from "../../features/browser/prefs";
import { howFrom, useWorkspace } from "../../features/workspace/store";
import { useFlip } from "../../lib/flip";
import { usePluginsVersion } from "../../plugins/registry";
import { keyHint, withKey } from "../../features/shortcuts/store";
import { Icon } from "../../ui/Icon";
import { sidebarNav, type NavItem } from "../nav";
import { useNavPins } from "../nav-pins";
import { openView, useActive, useNavMenu } from "../NavRow";
import { countWords, useViewCounts } from "./view-counts";
import { dragView, takesViews } from "./view-drag";

/** The view in the focused tab, as the list names it: a journal page is the journal. */
const openNow = (s: ReturnType<typeof useWorkspace.getState>): string =>
  s.place.view === "page" && s.place.path?.startsWith("journal/") ? "journal" : s.place.view === "web" ? "browser" : s.place.view;

const HOME = { id: "home", label: "Home", icon: "home" } as const;

interface RowProps {
  item: Pick<NavItem, "id" | "label" | "icon"> | typeof HOME;
  count?: number;
  pinned: boolean;
  /** The one Tab goes to. */
  stop: boolean;
  onMenu?: (event: MouseEvent) => void;
}

function ViewRow({ item, count = 0, pinned, stop, onMenu }: RowProps) {
  const active = useActive(item.id);
  return (
    <button
      type="button"
      tabIndex={stop ? 0 : -1}
      aria-current={active ? "page" : undefined}
      aria-description={count > 0 ? countWords(item.id, count) : undefined}
      title={withKey(item.label, keyHint(item.id) ?? "")}
      data-nav-main=""
      data-view={item.id}
      data-pinned={pinned ? "" : undefined}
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
        <span className="side-count" aria-hidden="true" title={countWords(item.id, count)}>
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
  const { counts, waiting } = useViewCounts();
  const shown = sidebarNav(pins.pinned, { open, counted: waiting });
  const [last, setLast] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const takes = useMemo(() => takesViews(() => line.current), []);
  useFlip(box, shown.map((item) => item.id).join(" "));

  const ids = ["home", ...shown.map((item) => item.id)];
  const stop = [last, open].find((id) => id !== null && ids.includes(id)) ?? "home";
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
    <div ref={box} role="group" aria-label="Views" className="side-views" onKeyDown={onKeyDown} onFocus={(event) => setLast((event.target as HTMLElement).dataset.view ?? null)} {...takes}>
      <ViewRow item={HOME} pinned={false} stop={stop === "home"} />
      {shown.map((item) => (
        <ViewRow key={item.id} item={item} count={counts[item.id]} pinned={pins.pinned.includes(item.id)} stop={stop === item.id} onMenu={(event) => onMenu(event, item)} />
      ))}
      <div ref={line} className="side-line" aria-hidden="true" hidden />
      {menu}
    </div>
  );
}
