// The list that opens over the message box after "/", "@" or "[[". The cursor
// stays in the box, which names the current row with aria-activedescendant.

import { useEffect, useRef } from "react";

import { IconOrEmoji } from "../../../ui/IconOrEmoji";
import { Wait } from "../../../ui/Wait";
import { useOccludesElement } from "../../browser/occlusion";
import type { BoxMenuState } from "./useBoxMenu";

/** The id of a row, for the box to point at. */
export const rowId = (list: string, key: string) => `${list}-${key.replace(/[^\w-]/g, "_")}`;

export function BoxMenu({ id, menu }: { id: string; menu: BoxMenuState }) {
  const box = useRef<HTMLDivElement>(null);
  useOccludesElement(box);
  const { active, close } = menu;
  useEffect(() => {
    if (active) document.getElementById(rowId(id, active.key))?.scrollIntoView?.({ block: "nearest" });
  }, [id, active]);
  const latest = useRef(close);
  latest.current = close;
  useEffect(() => {
    const onDown = (event: PointerEvent) => !box.current?.contains(event.target as Node) && latest.current();
    document.addEventListener("pointerdown", onDown, true);
    return () => document.removeEventListener("pointerdown", onDown, true);
  }, []);
  return (
    <div ref={box} id={id} role="listbox" aria-label={menu.label} aria-busy={menu.loading || undefined} className="kasten-chat-menu kasten-chat-box-menu">
      {menu.loading && <Wait label="Looking" />}
      {menu.groups.map((group) => (
        <div key={group.label} role="group" aria-label={group.label}>
          <p className="kasten-chat-menu-title" aria-hidden="true">
            {group.label}
          </p>
          {group.items.map((item) => (
            <div
              key={item.key}
              id={rowId(id, item.key)}
              role="option"
              aria-label={item.label}
              aria-selected={item.key === active?.key}
              className="kasten-chat-box-row"
              // The press would take the cursor out of the box.
              onMouseDown={(event) => event.preventDefault()}
              onMouseMove={() => item.key !== active?.key && menu.setActive(item.key)}
              onClick={() => menu.pick(item)}
            >
              <IconOrEmoji icon={item.icon} />
              <span className="kasten-chat-menu-label">{item.label}</span>
              {item.detail && <small>{item.detail}</small>}
            </div>
          ))}
        </div>
      ))}
      {menu.note && <p className="kasten-chat-menu-empty">{menu.note}</p>}
    </div>
  );
}
