// "Customize layout" above a page's title: this page's font, text size and
// width (the same controls as in its ••• menu), and whether its properties are
// folded. It floats over the window, so that no pane or peek cuts it off.

import { useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import type { NoteMeta } from "../../../lib/vault/types";
import { besideButton, naturalSize, windowSize, type MenuSpot } from "../../../shell/menu-place";
import { PageStyle } from "../../../shell/PageStyle";
import { Segmented } from "../../../ui/Segmented";
import { Popup } from "../../pages/page/Popup";
import { useFolded } from "./PropertiesFold";
import { setFoldChoice } from "./properties-fold";

const FOLDS = [
  { value: "shown", label: "Shown" },
  { value: "folded", label: "Folded" },
] as const;

interface CustomizeLayoutProps {
  note: NoteMeta;
  path: string;
  /** Whether the page has properties to fold. */
  props: boolean;
  anchor: RefObject<HTMLElement | null>;
  onClose: () => void;
}

export function CustomizeLayout({ note, path, props, anchor, onClose }: CustomizeLayoutProps) {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  // Placed before the first paint, and again as the window or the page scrolls. Not when a choice
  // moves the button: the next choice stays under the pointer.
  useLayoutEffect(() => {
    const place = (event?: Event) => {
      const popup = box.current?.firstElementChild as HTMLElement | null | undefined;
      const button = anchor.current?.getBoundingClientRect();
      if (popup && button && !popup.contains((event?.target as Node | undefined) ?? null)) setSpot(besideButton(button, naturalSize(popup), windowSize(), "left"));
    };
    const moved = (event: Event) => (event.type === "resize" ? place() : place(event));
    place();
    window.addEventListener("resize", moved);
    window.addEventListener("scroll", moved, true);
    return () => {
      window.removeEventListener("resize", moved);
      window.removeEventListener("scroll", moved, true);
    };
  }, [anchor]);
  const folded = useFolded(note, false);

  return createPortal(
    <div ref={box} className="fixed z-(--z-popover)" style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, opacity: 0 }}>
      <Popup label="Customize layout" anchor={anchor} onClose={onClose} className="kasten-customize" style={{ maxHeight: spot?.maxHeight }}>
        <PageStyle path={path} />
        {props && (
          <div className="kasten-customize-props">
            <span aria-hidden="true">Properties</span>
            <Segmented radio label="Properties" value={folded ? "folded" : "shown"} choices={FOLDS} onChange={(value) => setFoldChoice(note, value === "folded")} />
          </div>
        )}
      </Popup>
    </div>,
    document.body,
  );
}
