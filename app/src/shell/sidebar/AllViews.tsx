// "All views": every view there is, by group, over the button at the foot of
// the sidebar that opens it. What is typed finds one by name, the arrows and
// Enter open it, its pin keeps it in the sidebar, and it can be dragged there.
// The Trash is the last one and stays in view, however low the window.

import { useLayoutEffect, useMemo, useRef, useState, type DragEvent, type RefObject } from "react";

import { useBrowserOn } from "../../features/browser/prefs";
import { Popup } from "../../features/pages/page/Popup";
import { useReview } from "../../features/review/store";
import { howFrom } from "../../features/workspace/store";
import { usePluginsVersion } from "../../plugins/registry";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { Row } from "../../ui/Row";
import { RowList } from "../../ui/RowList";
import { SearchField } from "../../ui/SearchField";
import { useListField, useListKeys } from "../../ui/useListKeys";
import { withKeysToPage } from "../keys-to-page";
import { availableNav, bestNav, groupedNav, type NavItem } from "../nav";
import { useNavPins, type NavPins } from "../nav-pins";
import { openView, useActive, useNavMenu } from "../NavRow";
import { countWords, useViewCounts } from "./view-counts";
import { dragView } from "./view-drag";

/** The view that stands apart, at the foot. */
const LAST = "trash";

function ViewRow({ item, count = 0, pins }: { item: NavItem; count?: number; pins: NavPins }) {
  const active = useActive(item.id);
  const pinned = pins.pinned.includes(item.id);
  const says = pinned ? `Unpin ${item.label} from the sidebar` : `Pin ${item.label} to the sidebar`;
  return (
    <Row
      id={item.id}
      title={item.label}
      active={active}
      draggable
      onDragStart={(event) => dragView(event, item.id)}
      mark={<Icon name={item.icon} className="size-4" />}
      facts={count > 0 ? <span title={countWords(item.id, count)}>{count.toLocaleString()}</span> : undefined}
      className={pinned ? "is-pinned" : ""}
      actions={
        <IconButton icon={pinned ? "pin" : "pin-off"} size="sm" label={says} title={pinned ? "Unpin from the sidebar" : "Pin to the sidebar"} aria-pressed={pinned} onClick={() => (pinned ? pins.unpin(item.id) : pins.pin(item.id))} />
      }
    />
  );
}

export function AllViews({ anchor, onClose }: { anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  // The Browser joins once it is turned on, Review while proposals wait, and what plugins add while they are on.
  useBrowserOn();
  useReview((s) => s.proposals.length);
  usePluginsVersion();
  const pins = useNavPins();
  const { counts } = useViewCounts();
  const { openMenu, menu } = useNavMenu(pins);
  const [query, setQuery] = useState("");
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const groups = groupedNav(availableNav(), query)
    .map((group) => ({ ...group, items: group.items.filter((item) => item.id !== LAST) }))
    .filter((group) => group.items.length > 0);
  const trash = groupedNav(availableNav(), query)
    .flatMap((group) => group.items)
    .find((item) => item.id === LAST);
  const items = [...groups.flatMap((group) => group.items), ...(trash ? [trash] : [])];
  const names = items.map((item) => item.id).join(" ");
  // Kept while the same views are left, so that the list's keys keep their place.
  const rows = useMemo(() => (names ? names.split(" ") : []), [names]);
  const keys = useListKeys({
    rows,
    textOf: (id) => items.find((item) => item.id === id)?.label ?? "",
    onOpen: (id, event) => {
      onClose();
      withKeysToPage(() => openView(id, howFrom(event)), true);
    },
    onMenu: (id, at) => {
      const item = items.find((one) => one.id === id);
      if (item) openMenu(at, item);
    },
  });
  const field = useListField(keys, "grid");
  // The one that fits best shows as the one Enter opens.
  const best = query.trim() ? (bestNav(items, query)?.id ?? null) : null;
  useLayoutEffect(() => {
    keys.adopt({ current: best, place: keys.shape.at.get(best ?? "") ?? 0, run: null });
    keys.reveal();
  }, [keys, query, best]);

  return (
    <Popup label="All views" anchor={anchor} onClose={onClose} className={`side-all${dragging ? " is-dragging" : ""}`} style={NO_FIT}>
      <div
        ref={box}
        className="contents"
        // Out of the way while a view is carried to the sidebar under it: it has to stay on the page, or the drag would end.
        onDragStart={(event: DragEvent) => event.dataTransfer.types.length > 0 && requestAnimationFrame(() => setDragging(true))}
        onDragEnd={onClose}
      >
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Find a view"
          input={{
            ...field,
            spellCheck: false,
            autoComplete: "off",
            onKeyDown: (event) => {
              if (event.key === "Enter" && keys.state.current === null) keys.press({ type: "go", to: "first" });
              field.onKeyDown(event);
            },
          }}
        />
        <RowList label="Views" keys={keys} size="nav" still={query !== ""} className="side-all-list">
          <div className="side-all-rows" role="presentation">
            {groups.map((group) => (
              <div key={group.id} role="rowgroup" aria-label={group.label}>
                <div className="side-all-head" aria-hidden="true">
                  {group.label}
                </div>
                {group.items.map((item) => (
                  <ViewRow key={item.id} item={item} count={counts[item.id]} pins={pins} />
                ))}
              </div>
            ))}
            {items.length === 0 && <p className="side-nothing">No view is called “{query.trim()}”.</p>}
          </div>
          {trash && (
            <div role="rowgroup" className="side-all-foot">
              <ViewRow item={trash} pins={pins} />
            </div>
          )}
        </RowList>
      </div>
      {menu}
    </Popup>
  );
}

/** Its own height is set in sidebar.css: the list in it scrolls, and not the field and the Trash with it. */
const NO_FIT = {};
