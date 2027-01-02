// The list inside a pop-up that has one thing to choose: a drop-down's
// options, a filter's choices. A long one gets a field to narrow it by
// typing. ↑ ↓ (and Home, End without a field) move, Enter or a click chooses.
// Where several can be on at once, that turns one on or off.

import { useEffect, useId, useState, type KeyboardEvent } from "react";

import { Icon } from "./Icon";
import { IconOrEmoji } from "./IconOrEmoji";

export interface ChoiceOption {
  value: string;
  label: string;
  /** Small text at the right, such as a count. */
  detail?: string;
  /** A heading above this option when it starts a new group of options. */
  group?: string;
  /** An emoji or a line icon ("icon:page", glyph.ts). */
  icon?: string;
}

/** A list longer than this has the field. */
const SHORT = 8;
/** Drawn at once; the arrows draw on, and typing finds the rest. */
const MOST = 200;

interface ChoiceListProps {
  /** What is chosen, for screen readers: "Project". */
  label: string;
  value: string | null;
  /** Several can be on at once: the values of those that are. `value` is not read then. */
  picked?: readonly string[];
  options: readonly ChoiceOption[];
  /** The field to type in; by default for more than eight options. */
  filterable?: boolean;
  placeholder?: string;
  /** Offers what was typed as a choice too, in these words; null when it cannot be one. */
  free?(typed: string): string | null;
  onPick(value: string): void;
}

export function ChoiceList({ label, value, picked, options, filterable = options.length > SHORT, placeholder = "Type to filter…", free, onPick }: ChoiceListProps) {
  const id = useId();
  const [typed, setTyped] = useState("");
  // Null until something is typed or moved: at the chosen one, also when the options come later.
  const [asked, setAsked] = useState<number | null>(null);
  const isOn = (option: ChoiceOption) => (picked ? picked.includes(option.value) : option.value === value);
  const own = typed.trim();
  const q = own.toLowerCase();
  const matching = options.filter((o) => !q || o.label.toLowerCase().includes(q) || o.detail?.toLowerCase().includes(q) || o.value.toLowerCase() === q);
  const offer = own && !options.some((o) => o.value.toLowerCase() === q) ? free?.(own) : null;
  const shown: readonly ChoiceOption[] = offer ? [...matching, { value: own, label: offer }] : matching;
  const current = Math.min(asked ?? Math.max(0, shown.findIndex(isOn)), Math.max(0, shown.length - 1));
  const drawn = shown.slice(0, Math.max(MOST, current + 20));

  useEffect(() => {
    document.getElementById(`${id}-${current}`)?.scrollIntoView?.({ block: "nearest" });
  }, [id, current]);

  const choose = (index: number) => {
    const option = shown[index];
    if (!option) return;
    // It stays open: the next one is chosen from here.
    if (picked) setAsked(index);
    onPick(option.value);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const key = event.key;
    if (key === "ArrowDown") setAsked(Math.min(current + 1, shown.length - 1));
    else if (key === "ArrowUp") setAsked(Math.max(current - 1, 0));
    else if (key === "Home" && !filterable) setAsked(0);
    else if (key === "End" && !filterable) setAsked(shown.length - 1);
    else if (key === "Enter" || (key === " " && !filterable)) choose(current);
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className="flex min-h-0 flex-col" onKeyDown={onKeyDown}>
      {filterable && (
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-3">
          <Icon name="search" className="size-4 text-muted" />
          <input
            autoFocus
            value={typed}
            aria-label={`Find in ${label}`}
            aria-controls={`${id}-list`}
            aria-activedescendant={shown.length > 0 ? `${id}-${current}` : undefined}
            placeholder={placeholder}
            onChange={(event) => {
              setTyped(event.target.value);
              setAsked(0);
            }}
            className="h-9 min-w-0 flex-1 bg-transparent text-13 outline-none placeholder:text-muted"
          />
        </div>
      )}
      <div
        id={`${id}-list`}
        role="listbox"
        aria-label={label}
        aria-multiselectable={picked ? true : undefined}
        tabIndex={filterable ? -1 : 0}
        aria-activedescendant={!filterable && shown.length > 0 ? `${id}-${current}` : undefined}
        className="max-h-64 min-h-0 overflow-y-auto overscroll-contain py-1 pl-1 pr-[max(0px,calc(4px-var(--bar)))] outline-none"
      >
        {shown.length === 0 && <p className="px-2.5 py-2 text-13 text-muted">Nothing matches</p>}
        {drawn.map((option, i) => (
          <div key={option.value} role="presentation">
            {option.group !== undefined && option.group !== shown[i - 1]?.group && (
              <p aria-hidden="true" className="px-2 pb-0.5 pt-2 text-12 font-medium text-muted">
                {option.group}
              </p>
            )}
            <div
              id={`${id}-${i}`}
              role="option"
              aria-label={option.detail ? `${option.label} ${option.detail}` : undefined}
              aria-selected={isOn(option)}
              onMouseMove={() => asked !== i && setAsked(i)}
              onClick={() => choose(i)}
              className={`flex h-8 w-full cursor-pointer items-center gap-2 rounded-md px-2 text-left text-13 ${i === current ? "bg-hover" : ""}`}
            >
              <span className="grid w-4 shrink-0 place-items-center text-accent" aria-hidden="true">
                {isOn(option) && <Icon name="check" className="size-3.5" />}
              </span>
              {option.icon && (
                <span className="grid w-5 shrink-0 place-items-center text-muted" aria-hidden="true">
                  <IconOrEmoji icon={option.icon} />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate">{option.label}</span>
              {option.detail && <span className="shrink-0 text-12 text-muted">{option.detail}</span>}
            </div>
          </div>
        ))}
        {drawn.length < shown.length && <p className="px-2.5 py-2 text-12 text-muted">{(shown.length - drawn.length).toLocaleString()} more: type to find one</p>}
      </div>
    </div>
  );
}
