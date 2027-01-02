// One filter's choices in a pop-up. Its code loads on demand: a view's bar is
// drawn without it (FilterChips.tsx).

import "../features/pages/page/popups.css";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { createPortal } from "react-dom";

import { Popup } from "../features/pages/page/Popup";
import { besideButton, naturalSize, windowSize, type MenuSpot } from "../shell/menu-place";
import { ChoiceList } from "./ChoiceList";
import type { FilterDef } from "./FilterChips";

const chosenOf = (filter: FilterDef) => (filter.chosen !== undefined ? filter.chosen : filter.value === null ? null : (filter.options.find((o) => o.label === filter.value)?.value ?? null));

export interface FilterChoicesProps {
  filter: FilterDef;
  anchor: RefObject<HTMLElement | null>;
  onDone(): void;
  onClose(): void;
}

/** One filter's choices, beside what opened them and always inside the window. */
export function FilterChoices({ filter, anchor, onDone, onClose }: FilterChoicesProps) {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  // Placed before the first paint; it follows its button, also when the chips before it change their width.
  useLayoutEffect(() => {
    const place = () => {
      const button = anchor.current?.getBoundingClientRect();
      const panel = box.current?.firstElementChild as HTMLElement | null;
      if (!button || !panel) return;
      const next = besideButton(button, naturalSize(panel), windowSize(), "left");
      setSpot((was) => (was && was.left === next.left && was.top === next.top && was.maxHeight === next.maxHeight ? was : next));
    };
    const scrolled = (event: Event) => {
      if (!box.current?.contains(event.target as Node)) place();
    };
    place();
    const grown = new ResizeObserver(place);
    if (box.current?.firstElementChild) grown.observe(box.current.firstElementChild);
    if (anchor.current) grown.observe(anchor.current);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", scrolled, true);
    return () => {
      grown.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", scrolled, true);
    };
  }, [anchor]);
  // The list or the row it was opened from has keys of its own; the window's shortcuts still hear theirs.
  const keep = (event: KeyboardEvent) => {
    if (!event.ctrlKey && !event.metaKey && !event.altKey && !/^F\d+$/.test(event.key)) event.stopPropagation();
  };
  const long = filter.options.length > 8;
  return createPortal(
    <div ref={box} className="fixed z-(--z-popover)" style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, opacity: 0 }} onKeyDown={keep}>
      <Popup label={filter.label} anchor={anchor} onClose={onClose} className="ui-filter-choices" style={{ maxHeight: spot?.maxHeight }}>
        {!long && (
          <p className="ui-filter-heading" aria-hidden="true">
            {filter.label}
          </p>
        )}
        <ChoiceList
          key={filter.id}
          label={filter.label}
          value={chosenOf(filter)}
          picked={filter.picked}
          options={filter.options}
          filterable={long}
          placeholder={`Find in ${filter.label.toLowerCase()}…`}
          onPick={(value) => {
            if (!filter.picked) onDone();
            filter.onPick(value);
          }}
        />
        {filter.more?.()}
      </Popup>
    </div>,
    document.body,
  );
}
