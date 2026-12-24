import { useRef, useState, type MouseEvent, type ReactNode } from "react";

import { FloatingMenu } from "./FloatingMenu";
import type { MenuEntry } from "./menu-types";
import { MenuItems } from "./MenuRows";

export type { MenuCustom, MenuEntry, MenuFoot, MenuHeading, MenuItem, MenuSubmenu } from "./menu-types";
export { MenuItems };

interface MenuProps {
  label: string;
  /** Items, with headings over groups of them and rows that open a submenu. */
  items: MenuEntry[];
  /** The button's face. */
  children: ReactNode;
  buttonClass?: string;
  /** Classes for the box around the button, such as full width. */
  wrapClass?: string;
  align?: "left" | "right";
  /** Extra content above the items, such as page options. */
  header?: ReactNode;
  /** The button's place in the Tab order; -1 takes it out (a list that moves between its rows with the arrows, and opens this menu with the context-menu key). */
  buttonTabIndex?: number;
}

/** A button that opens a menu (FloatingMenu.tsx) beside it. Opened from the
 * keyboard, the first item has the focus; closing gives it back to the button. */
export function Menu({ label, items, children, buttonClass = "", wrapClass = "", align = "right", header, buttonTabIndex }: MenuProps) {
  const [open, setOpen] = useState<false | "pointer" | "keys">(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <span className={`relative ${wrapClass || "inline-flex"}`}>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={Boolean(open)}
        tabIndex={buttonTabIndex}
        className={buttonClass}
        onClick={(event) => {
          event.stopPropagation();
          // A click from the keyboard (Enter or Space) has no pointer detail.
          setOpen((o) => (o ? false : event.detail === 0 ? "keys" : "pointer"));
        }}
        onKeyDown={(event) => {
          if (open || event.key !== "ArrowDown") return;
          event.preventDefault();
          setOpen("keys");
        }}
      >
        {children}
      </button>
      {open && <FloatingMenu label={label} items={items} at={align} anchor={button} firstFocused={open === "keys"} header={header} onClose={() => setOpen(false)} />}
    </span>
  );
}

/** Right-click on a row opens the row's own menu (its "…" button), where
 * it has one, in place of the browser's. */
export function openRowMenu(event: MouseEvent<HTMLElement>): void {
  const button = event.currentTarget.querySelector<HTMLButtonElement>('[aria-haspopup="menu"]');
  if (!button) return;
  event.preventDefault();
  // A click with a pointer's detail, so the menu opens as for the pointer.
  button.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
}
