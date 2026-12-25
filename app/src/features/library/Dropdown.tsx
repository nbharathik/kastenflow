import "../pages/editor/styles/tokens.css";
import "../pages/page/popups.css";

import { useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { inPane, windowSize } from "../../shell/menu-place";
import { ChoiceList, type ChoiceOption } from "../../ui/ChoiceList";
import { Icon } from "../../ui/Icon";
import { Popup } from "../pages/page/Popup";

export type DropdownOption = ChoiceOption;

export interface DropdownProps {
  /** The control's name, read out with what it shows: "Project". */
  label: string;
  value: string;
  options: readonly DropdownOption[];
  onChange(value: string): void;
  /** What the button says; by default the chosen option's label. */
  display?: string;
  /** Not the default choice: the button shows as set. */
  active?: boolean;
  /** A box to type in, to narrow a long list; by default shown for more than eight options. */
  filterable?: boolean;
  /** Without a box round it, for a bar that steps back. */
  quiet?: boolean;
  /** Under the list, such as fields for a month or a range; closes the popup when asked. */
  footer?: (close: () => void) => ReactNode;
}

const control = "rounded-lg text-13 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-accent/50";
const idle = "h-8 border border-line bg-raised text-ink hover:bg-hover";
const set = "h-8 border border-accent/55 bg-accent/12 font-medium text-accent";
const bare = "h-7 text-muted hover:bg-hover hover:text-ink aria-expanded:bg-hover aria-expanded:text-ink";

/** A themed drop-down in place of the browser's select: a button that opens a
 * list under it, narrowed as you type when it is long. ↑ ↓ Home End move, Enter
 * or a click chooses, Esc closes. */
export function Dropdown({ label, value, options, onChange, display, active = false, filterable, quiet = false, footer }: DropdownProps) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const text = display ?? options.find((o) => o.value === value)?.label ?? value;
  return (
    <span className="relative inline-flex">
      <button
        ref={button}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${text}`}
        onClick={() => setOpen((was) => !was)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
          event.preventDefault();
          setOpen(true);
        }}
        className={`${control} ${quiet ? bare : active ? set : idle} flex max-w-[13rem] cursor-pointer items-center gap-1.5 pl-2.5 pr-2`}
      >
        <span className="truncate">{text}</span>
        <Icon name="chevron" className={`size-3.5 shrink-0 rotate-90 ${active && !quiet ? "text-accent" : "text-muted"}`} />
      </button>
      {open && (
        <Popup label={label} anchor={button} onClose={() => setOpen(false)} className="top-full mt-1 w-64 max-w-[calc(100vw-1rem)] overflow-hidden">
          <Panel label={label} value={value} options={options} filterable={filterable} footer={footer} anchor={button} onPick={onChange} close={() => setOpen(false)} />
        </Popup>
      )}
    </span>
  );
}

interface PanelProps extends Pick<DropdownProps, "label" | "value" | "options" | "filterable" | "footer"> {
  anchor: RefObject<HTMLElement | null>;
  onPick(value: string): void;
  close(): void;
}

function Panel({ label, value, options, filterable, footer, anchor, onPick, close }: PanelProps) {
  const root = useRef<HTMLDivElement>(null);

  // Under its button, moved over where it would leave the pane: beyond that it is cut off, or lies under the sidebar.
  useLayoutEffect(() => {
    const place = () => {
      const popup = root.current?.parentElement;
      const button = anchor.current;
      if (!popup || !button) return;
      const pane = button.closest(".kasten-pane, [role='dialog']")?.getBoundingClientRect();
      popup.style.maxWidth = "";
      const spot = inPane(button.getBoundingClientRect().left, popup.offsetWidth, pane, windowSize());
      popup.style.left = `${spot.left}px`;
      popup.style.maxWidth = `${spot.maxWidth}px`;
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [anchor]);

  return (
    // Esc closes the list only, not the selection or view behind it.
    <div ref={root} onKeyDown={(event) => event.key === "Escape" && event.stopPropagation()}>
      <ChoiceList
        label={label}
        value={value}
        options={options}
        filterable={filterable}
        onPick={(next) => {
          onPick(next);
          close();
        }}
      />
      {footer?.(close)}
    </div>
  );
}
