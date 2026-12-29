import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { keyHint } from "../features/shortcuts/store";
import { Icon } from "../ui/Icon";
import { menuItems, moveInMenu, typeInMenu } from "../ui/menu-keys";
import { besideRow, naturalSize, windowSize, type MenuSpot } from "./menu-place";
import type { MenuEntry, MenuSubmenu } from "./menu-types";

/** The pointer rests this long on a row before its submenu opens, and on another row before it closes. */
const REST_MS = 120;

const ROW_CLASS = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-13 outline-none hover:bg-hover focus:bg-hover";

/** The rows of a menu: each item a button, headings and dividers between groups,
 * and rows that open a submenu. `onPick` runs first (the menu closes), then
 * the item. Shared by `Menu`, `PointMenu` and the Open menu, so every menu
 * looks and answers the same. */
export function MenuItems({ items, onPick }: { items: MenuEntry[]; onPick: () => void }) {
  return (
    <>
      {items.map((item, i) => {
        if (item === "divider") return <hr key={`d${i}`} className="my-1 border-line" />;
        if ("heading" in item) {
          return (
            <div key={`h${i}`} role="presentation" className="kasten-popup-heading">
              {item.heading}
            </div>
          );
        }
        if ("custom" in item) return <div key={`c${item.id}`}>{item.custom}</div>;
        if ("submenu" in item) return <SubmenuRow key={item.label} item={item} onPick={onPick} />;
        if ("foot" in item) {
          return (
            <div key="foot" className="kasten-menu-foot">
              <MenuItems items={item.foot} onPick={onPick} />
            </div>
          );
        }
        const hint = item.hint ?? (item.command && keyHint(item.command));
        return (
          <button
            key={item.id ?? item.label}
            type="button"
            title={item.title}
            role={item.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={item.checked}
            aria-disabled={item.disabled || undefined}
            tabIndex={-1}
            className={`${ROW_CLASS} ${item.disabled ? "pointer-events-none opacity-40" : item.danger ? "text-danger" : ""}`}
            onClick={(event) => {
              event.stopPropagation();
              if (item.disabled) return;
              onPick();
              item.onSelect();
            }}
          >
            {item.checked !== undefined ? (
              <span className="flex w-5 justify-center text-accent">{item.checked && <Icon name="check" className="size-4" />}</span>
            ) : (
              item.icon !== undefined && <span className="flex w-5 justify-center text-muted">{item.icon}</span>
            )}
            <span data-menu-label="" className={`flex-1 ${item.title ? "max-w-80 truncate" : "whitespace-nowrap"}`}>{item.label}</span>
            {hint && <span data-keys="" className="whitespace-nowrap pl-3 text-12 text-muted">{hint}</span>}
          </button>
        );
      })}
    </>
  );
}

/** A row that opens its list beside it: a click, Enter or → opens it with the
 * first item focused, a pointer that rests on it opens it too; ← or Escape
 * closes it and gives the focus back to the row. */
function SubmenuRow({ item, onPick }: { item: MenuSubmenu; onPick: () => void }) {
  const [open, setOpen] = useState<false | "rest" | "asked">(false);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  const row = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const timer = useRef(0);

  // Placed before the first paint.
  useLayoutEffect(() => {
    const anchor = row.current?.getBoundingClientRect();
    if (open && anchor && list.current) setSpot(besideRow(anchor, naturalSize(list.current), windowSize()));
  }, [open]);

  useEffect(() => {
    if (open === "asked") menuItems(list.current)[0]?.focus({ preventScroll: true });
  }, [open]);

  // The pointer over another row of the same menu closes it, once it rests there.
  useEffect(() => {
    const menu = row.current?.closest<HTMLElement>('[role="menu"]');
    if (!menu) return;
    const over = (event: PointerEvent) => {
      const target = event.target as Element;
      clearTimeout(timer.current);
      if (row.current?.contains(target)) timer.current = window.setTimeout(() => setOpen((o) => o || "rest"), REST_MS);
      else if (open && !list.current?.contains(target)) timer.current = window.setTimeout(() => setOpen(false), REST_MS * 2);
    };
    const out = () => !open && clearTimeout(timer.current);
    menu.addEventListener("pointerover", over);
    menu.addEventListener("pointerleave", out);
    return () => {
      clearTimeout(timer.current);
      menu.removeEventListener("pointerover", over);
      menu.removeEventListener("pointerleave", out);
    };
  }, [open]);

  const close = () => {
    setOpen(false);
    row.current?.focus();
  };

  return (
    <>
      <button
        ref={row}
        type="button"
        role="menuitem"
        aria-haspopup="menu"
        aria-expanded={Boolean(open)}
        tabIndex={-1}
        className={ROW_CLASS}
        onClick={(event) => {
          event.stopPropagation();
          setOpen("asked");
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowRight") return;
          event.preventDefault();
          setOpen("asked");
        }}
      >
        {item.icon !== undefined && <span className="flex w-5 justify-center text-muted">{item.icon}</span>}
        <span data-menu-label="" className="flex-1 whitespace-nowrap">
          {item.label}
        </span>
        <Icon name="chevron" className="size-3 text-muted" />
      </button>
      {open && (
        // Out of sight until it is placed, but not `visibility: hidden`: a hidden item cannot take the focus.
        <div
          ref={list}
          role="menu"
          aria-label={item.label}
          data-menu-sub=""
          tabIndex={-1}
          className="kasten-popup kasten-menu-box"
          style={spot ?? { left: 0, top: 0, opacity: 0 }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft" || event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              close();
            } else if (moveInMenu(event, list.current) || typeInMenu(event, list.current)) {
              event.stopPropagation();
            }
          }}
        >
          <MenuItems items={item.submenu} onPick={onPick} />
        </div>
      )}
    </>
  );
}
