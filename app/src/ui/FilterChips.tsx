// Filters that stay out of sight until they are used. A view's bar has one
// button, which opens a menu of the filters and then one filter's choices;
// only the filters that are on stand on the page, each as a chip that says
// its choice, opens its choices again, and has an × to take it off.
//
// A view keeps its filters where it likes and describes each as a
// `FilterDef`. One with a single choice ("Only archived") is a switch: the
// menu turns it on and off itself.

import "../features/pages/page/popups.css";
import "./filter-chips.css";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { Popup } from "../features/pages/page/Popup";
import { FloatingMenu } from "../shell/FloatingMenu";
import { besideButton, naturalSize, windowSize, type MenuSpot } from "../shell/menu-place";
import type { MenuEntry } from "../shell/menu-types";
import { IconButton } from "./Button";
import { ChoiceList, type ChoiceOption } from "./ChoiceList";
import { Icon, type IconName } from "./Icon";
import { byKeyboard } from "./last-input";
import { focusIsLost } from "./place";

export interface FilterDef {
  id: string;
  /** What it filters by: "Project". */
  label: string;
  icon?: IconName;
  /** The words of the choice that is on, or null while it is off. */
  value: string | null;
  /** The value of that choice, where its words alone would not tell it from another. */
  chosen?: string | null;
  options: readonly ChoiceOption[];
  onPick(value: string): void;
  onClear(): void;
  /** Its choices come from the vault, so that there may be just one: still a list, and no switch. */
  list?: boolean;
  /** More under the choices, such as fields for a range of days. */
  more?(): ReactNode;
}

/** One choice and nothing else: on or off. */
const isSwitch = (filter: FilterDef) => filter.options.length === 1 && !filter.more && !filter.list;
const chosenOf = (filter: FilterDef) => (filter.chosen !== undefined ? filter.chosen : filter.value === null ? null : (filter.options.find((o) => o.label === filter.value)?.value ?? null));

/** The button, an icon without words, for the pane's row or a bar: opens a menu of the filters, then of one filter's choices. */
export function FilterButton({ filters, label = "Filter" }: { filters: readonly FilterDef[]; label?: string }) {
  /** Nothing, the menu of filters, or the filter whose choices are open. */
  const [open, setOpen] = useState<null | "menu" | { id: string }>(null);
  const button = useRef<HTMLButtonElement>(null);
  const on = filters.filter((f) => f.value !== null).length;
  const picking = open !== null && open !== "menu" ? filters.find((f) => f.id === open.id) : undefined;
  const items = filters.map((filter): MenuEntry => {
    const icon = filter.icon && <Icon name={filter.icon} className="size-4" />;
    if (isSwitch(filter)) {
      const only = filter.options[0]!;
      const isOn = filter.value !== null;
      return { id: filter.id, label: only.label, icon, hint: only.detail, checked: isOn, onSelect: () => (isOn ? filter.onClear() : filter.onPick(only.value)) };
    }
    return { id: filter.id, label: filter.label, icon, hint: filter.value ?? undefined, onSelect: () => setOpen({ id: filter.id }) };
  });
  return (
    <>
      <IconButton
        ref={button}
        icon="filter"
        label={label}
        data-filter-button=""
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-description={on > 0 ? `${on} on` : undefined}
        onClick={() => setOpen((was) => (was === null ? "menu" : null))}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open !== null) return;
          event.preventDefault();
          setOpen("menu");
        }}
      />
      {open === "menu" && <FloatingMenu label={label} items={items} at="left" anchor={button} firstFocused={byKeyboard()} onClose={() => setOpen(null)} />}
      {picking && (
        // Escape goes back one step, to the filters; a press outside closes it all.
        <FilterChoices filter={picking} anchor={button} onDone={() => setOpen(null)} onClose={() => setOpen(byKeyboard() ? "menu" : null)} />
      )}
    </>
  );
}

/** Only the filters that are on, each a chip with its choice (a press opens its menu) and an ×, then "Clear". Nothing at all while none is on. */
export function FilterChips({ filters, onClearAll }: { filters: readonly FilterDef[]; onClearAll(): void }) {
  const row = useRef<HTMLDivElement>(null);
  const on = filters.filter((f) => f.value !== null);
  if (on.length === 0) return null;
  /** What was pressed goes away with its chip. The next chip's × takes the focus by itself (place.ts); after the last one it goes to the button that adds filters. */
  const leave = (act: () => void) => () => {
    const pane = row.current?.closest(".kasten-pane, [role='dialog']") ?? document;
    act();
    requestAnimationFrame(() => focusIsLost() && pane.querySelector<HTMLElement>("[data-filter-button]")?.focus({ preventScroll: true }));
  };
  return (
    <div ref={row} role="group" aria-label="Filters that are on" className="ui-filters">
      {on.map((filter) => (
        <FilterChip key={filter.id} filter={filter} onClear={leave(filter.onClear)} />
      ))}
      <button type="button" className="ui-filters-clear" onClick={leave(onClearAll)}>
        Clear
      </button>
    </div>
  );
}

function FilterChip({ filter, onClear }: { filter: FilterDef; onClear(): void }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <span className="ui-filter" data-item="">
      {isSwitch(filter) ? (
        <span className="ui-filter-body">
          <span className="ui-filter-value">{filter.value}</span>
        </span>
      ) : (
        <button
          ref={button}
          type="button"
          className="ui-filter-body"
          aria-label={`${filter.label}: ${filter.value}`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen((was) => !was)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown") setOpen(true);
            else if (event.key === "Delete" || event.key === "Backspace") onClear();
            else return;
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <span className="ui-filter-name">{filter.label}</span>
          <span className="ui-filter-value">{filter.value}</span>
        </button>
      )}
      <button type="button" data-next="" className="ui-filter-x" aria-label={`Remove filter: ${isSwitch(filter) ? filter.value : filter.label}`} title="Remove filter" onClick={onClear}>
        <Icon name="close" className="size-3" />
      </button>
      {open && <FilterChoices filter={filter} anchor={button} onDone={close} onClose={close} />}
    </span>
  );
}

/** One filter's choices, beside what opened them and always inside the window. */
function FilterChoices({ filter, anchor, onDone, onClose }: { filter: FilterDef; anchor: RefObject<HTMLElement | null>; onDone(): void; onClose(): void }) {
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
          options={filter.options}
          filterable={long}
          placeholder={`Find in ${filter.label.toLowerCase()}…`}
          onPick={(value) => {
            onDone();
            filter.onPick(value);
          }}
        />
        {filter.more?.()}
      </Popup>
    </div>,
    document.body,
  );
}
