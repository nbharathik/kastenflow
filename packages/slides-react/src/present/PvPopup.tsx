// A button of the presenter's window with a small list that opens at it. The window is a page of its own, without the editor's popovers.
// While the list is open its keys are its own: Space and the arrows must not also move the talk on, and Escape puts the list away and not
// the show. With the list closed they are the talk's again, though the button still has the focus.

import { type JSX, type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";

const ITEMS = '[role^="menuitem"], button, input';

export interface PvPopupProps {
  /** What the list is, for a screen reader. */
  label: string;
  open: boolean;
  setOpen(open: boolean): void;
  /** What is on the button. */
  button: ReactNode;
  className?: string;
  /** What the button does, on hover. */
  title?: string;
  /** The button's own name, where what is on it does not say it. */
  name?: string;
  /** Which way the list opens, and which edge of the button it is on. */
  place?: "up-right" | "down-left";
  /** The list holds a field, so it is a small form and not a menu. */
  form?: boolean;
  /** Changes when the list shows something else: its first item then has the keys. */
  page?: string;
  children: ReactNode;
}

export function PvPopup({ label, open, setOpen, button, className = "ks-pv-tool", title, name, place = "up-right", form = false, page, children }: PvPopupProps): JSX.Element {
  const box = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const first = list.current?.querySelector<HTMLElement>('[aria-checked="true"][role="menuitemradio"]') ?? list.current?.querySelector<HTMLElement>(ITEMS);
    first?.focus({ preventScroll: true });
  }, [open, page]);
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => {
      if (event.target instanceof Node && !box.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open, setOpen]);

  const keys = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!open || event.ctrlKey || event.metaKey) return;
    event.stopPropagation();
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      opener.current?.focus();
      return;
    }
    const inField = event.target instanceof HTMLInputElement;
    const by = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
    const items = [...(list.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    if (items.length === 0) return;
    let next: HTMLElement | undefined;
    if (by !== 0) next = items[(items.indexOf(document.activeElement as HTMLElement) + by + items.length) % items.length];
    else if (event.key === "Home" && !inField) next = items[0];
    else if (event.key === "End" && !inField) next = items[items.length - 1];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div ref={box} className="ks-pv-popup" onKeyDown={keys}>
      <button ref={opener} type="button" className={className} aria-haspopup={form ? "dialog" : "menu"} aria-expanded={open} title={title} aria-label={name} onClick={() => setOpen(!open)}>
        {button}
      </button>
      {open ? (
        <div ref={list} className="ks-pv-menu" data-place={place} role={form ? "dialog" : "menu"} aria-label={label}>
          {children}
        </div>
      ) : null}
    </div>
  );
}

export interface PvItemProps {
  label: string;
  /** The key that does the same. */
  hint?: string | undefined;
  /** On or off, for an item that switches; left out for one that does something. */
  checked?: boolean;
  /** One of several, of which one is on. */
  radio?: boolean;
  disabled?: boolean;
  /** It opens another page of the list. */
  more?: boolean;
  onPick(): void;
}

export function PvItem({ label, hint, checked, radio = false, disabled = false, more = false, onPick }: PvItemProps): JSX.Element {
  return (
    <button
      type="button"
      role={checked === undefined ? "menuitem" : radio ? "menuitemradio" : "menuitemcheckbox"}
      {...(checked === undefined ? {} : { "aria-checked": checked })}
      aria-disabled={disabled || undefined}
      className="ks-pv-menu-item"
      onClick={() => {
        if (!disabled) onPick();
      }}
    >
      <span className="ks-pv-menu-mark" aria-hidden="true">
        {checked ? "✓" : ""}
      </span>
      <span className="ks-pv-menu-label">{label}</span>
      {hint ? <kbd className="ks-pv-key">{hint}</kbd> : null}
      {more ? (
        <span className="ks-pv-menu-more" aria-hidden="true">
          ›
        </span>
      ) : null}
    </button>
  );
}
