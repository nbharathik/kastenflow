// The list under a part of a pane's path: what stands beside it, with the one
// open now marked, a field to filter by typing, and the arrows and Enter.

import "../features/pages/page/popups.css";
import "./menu.css";

import { useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { Popup } from "../features/pages/page/Popup";
import { getReady } from "../features/workspace/page/get-ready";
import { howFrom, useWorkspace } from "../features/workspace/store";
import { IconOrEmoji } from "../ui/IconOrEmoji";
import { Row } from "../ui/Row";
import { RowList } from "../ui/RowList";
import { SearchField } from "../ui/SearchField";
import { useListField, useListKeys } from "../ui/useListKeys";
import type { Beside } from "./beside";
import { besideButton, windowSize, type MenuSpot } from "./menu-place";

/** More than these are found by typing. */
const MOST = 200;
const MAX_HEIGHT = 360;

interface Props {
  label: string;
  items: Beside[];
  /** The one the path goes through now. */
  current?: string;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function SiblingsMenu({ label, items, current, anchor, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (q ? items.filter((item) => item.title.toLowerCase().includes(q)) : items).slice(0, MOST);
  }, [items, query]);
  const rows = useMemo(() => shown.map((item) => item.id), [shown]);
  const keys = useListKeys({
    rows,
    prefetch: (id) => {
      const target = items.find((i) => i.id === id)?.target;
      return getReady(typeof target === "string" ? target : target?.path);
    },
    onOpen: (id, event) => {
      const item = items.find((i) => i.id === id);
      onClose();
      if (!item) return;
      const { go, openPath } = useWorkspace.getState();
      if (typeof item.target === "string") openPath(item.target, howFrom(event as MouseEvent));
      else go(item.target, howFrom(event as MouseEvent));
    },
  });
  const field = useListField(keys);

  useLayoutEffect(() => {
    const place = () => {
      const button = anchor.current?.getBoundingClientRect();
      const list = box.current?.firstElementChild as HTMLElement | null;
      if (button && list) setSpot(besideButton(button, { width: list.offsetWidth, height: list.offsetHeight }, windowSize(), "left"));
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);
  // The arrows start at the one open now, or at the first of what was typed. The focus stays in the field.
  const start = !query && current && rows.includes(current) ? current : rows[0];
  useLayoutEffect(() => {
    if (start) keys.goTo(start, false);
  }, [keys, rows, start]);

  return createPortal(
    <div ref={box} className="fixed z-(--z-popover)" style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, opacity: 0 }}>
      <Popup label={label} anchor={anchor} onClose={onClose} className="kasten-siblings" style={{ maxHeight: Math.min(spot?.maxHeight ?? MAX_HEIGHT, MAX_HEIGHT) }}>
        <SearchField value={query} onChange={setQuery} placeholder="Type to filter" input={field} />
        {shown.length === 0 ? (
          <p className="px-2 py-1.5 text-13 text-muted">Nothing here is called that.</p>
        ) : (
          <RowList label={label} keys={keys} as="listbox" size="nav" still>
            {shown.map((item) => (
              <Row key={item.id} id={item.id} title={item.title} mark={<IconOrEmoji icon={item.icon} />} active={item.id === current} />
            ))}
          </RowList>
        )}
      </Popup>
    </div>,
    document.body,
  );
}
