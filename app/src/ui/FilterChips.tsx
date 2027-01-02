// Filters that stay out of sight until they are used. A view's bar has one
// button, which opens a menu of the filters and then one filter's choices;
// only the filters that are on stand on the page, each as a chip that says
// its choice, opens its choices again, and has an × to take it off.
//
// A view keeps its filters where it likes and describes each as a
// `FilterDef`. One with a single choice ("Only archived") is a switch: the
// menu turns it on and off itself.

import "./filter-chips.css";

import { useRef, useState, type ReactNode } from "react";

import { laterPart } from "../lib/later";
import { FloatingMenu } from "../shell/FloatingMenu";
import type { MenuEntry } from "../shell/menu-types";
import { IconButton } from "./Button";
import type { ChoiceOption } from "./ChoiceList";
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
  /** Of a filter that takes several choices at once: the values of those that are on. A press turns one on or off, and the list stays open for the next. */
  picked?: readonly string[];
  /** Small words beside it in the menu while it is off. */
  hint?: string;
  options: readonly ChoiceOption[];
  onPick(value: string): void;
  onClear(): void;
  /** Its choices come from the vault, so that there may be just one: still a list, and no switch. */
  list?: boolean;
  /** More under the choices, such as fields for a range of days. */
  more?(): ReactNode;
}

/** Its code comes in a quiet moment, or at the first press. */
const Choices = laterPart(() => import("./FilterChoices").then((m) => m.FilterChoices));

/** One choice and nothing else: on or off. */
const isSwitch = (filter: FilterDef) => filter.options.length === 1 && !filter.more && !filter.list && !filter.picked;

/** The words of several choices that are on, as short as a chip needs them; null while there is none. */
export function wordsOf(picked: readonly string[]): string | null {
  const [first, second] = picked;
  if (first === undefined) return null;
  return second === undefined ? first : picked.length === 2 ? `${first}, ${second}` : `${first} and ${picked.length - 1} more`;
}

/** The button, an icon without words, for the pane's row or a bar: opens a menu of the filters, then of one filter's choices. A view with one filter has its choices at once. */
export function FilterButton({ filters, label = "Filter" }: { filters: readonly FilterDef[]; label?: string }) {
  /** Nothing, the menu of filters, or the filter whose choices are open. */
  const [asked, setOpen] = useState<null | "menu" | { id: string }>(null);
  const button = useRef<HTMLButtonElement>(null);
  const only = filters.length === 1 && !isSwitch(filters[0]!) ? { id: filters[0]!.id } : null;
  const first = only ?? "menu";
  const on = filters.filter((f) => f.value !== null).length;
  const picking = asked !== null && asked !== "menu" ? filters.find((f) => f.id === asked.id) : undefined;
  // A filter may go with the last of its choices.
  const open = asked === "menu" || picking ? asked : null;
  const items = filters.map((filter): MenuEntry => {
    const icon = filter.icon && <Icon name={filter.icon} className="size-4" />;
    if (isSwitch(filter)) {
      const only = filter.options[0]!;
      const isOn = filter.value !== null;
      return { id: filter.id, label: only.label, icon, hint: only.detail, checked: isOn, onSelect: () => (isOn ? filter.onClear() : filter.onPick(only.value)) };
    }
    return { id: filter.id, label: filter.label, icon, hint: filter.value ?? filter.hint, onSelect: () => setOpen({ id: filter.id }) };
  });
  return (
    <>
      <IconButton
        ref={button}
        icon="filter"
        label={label}
        data-filter-button=""
        aria-haspopup={only ? "listbox" : "menu"}
        aria-expanded={open !== null}
        aria-description={on > 0 ? `${on} on` : undefined}
        onClick={() => setOpen(open === null ? first : null)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" || open !== null) return;
          event.preventDefault();
          setOpen(first);
        }}
      />
      {open === "menu" && <FloatingMenu label={label} items={items} at="left" anchor={button} firstFocused={byKeyboard()} onClose={() => setOpen(null)} />}
      {picking && (
        // Escape goes back one step, to the filters; a press outside closes it all.
        <Choices filter={picking} anchor={button} onDone={() => setOpen(null)} onClose={() => setOpen(byKeyboard() && !only ? "menu" : null)} />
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

/** One filter that is on, for a view whose filters stand in a menu of its own: looks as the chips above, with only its words and an ×. */
export function FilterTag({ label, mark, onRemove }: { label: string; mark?: ReactNode; onRemove(): void }) {
  return (
    <span className="ui-filter" data-item="">
      <span className="ui-filter-body">
        {mark}
        <span className="ui-filter-value" title={label}>
          {label}
        </span>
      </span>
      <RemoveFilter what={label} onPress={onRemove} />
    </span>
  );
}

function RemoveFilter({ what, onPress }: { what: string; onPress(): void }) {
  return (
    <button type="button" data-next="" className="ui-filter-x" aria-label={`Remove filter: ${what}`} title="Remove filter" onClick={onPress}>
      <Icon name="close" className="size-3" />
    </button>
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
      <RemoveFilter what={(isSwitch(filter) && filter.value) || filter.label} onPress={onClear} />
      {open && <Choices filter={filter} anchor={button} onDone={close} onClose={close} />}
    </span>
  );
}
