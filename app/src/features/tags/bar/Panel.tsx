// A small panel with fields beside a button of the bar. It is drawn at the
// top of the page, so that no pane or page cuts it off, and stays beside its
// button while things scroll.

import "../../pages/page/popups.css";

import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import { besideButton, windowSize, type MenuSpot } from "../../../shell/menu-place";
import { Popup } from "../../pages/page/Popup";

interface Props {
  label: string;
  anchor: RefObject<HTMLElement | null>;
  align?: "left" | "right";
  className?: string;
  onClose(): void;
  children: ReactNode;
}

export function Panel({ label, anchor, align = "left", className = "", onClose, children }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<MenuSpot | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const button = anchor.current;
      const panel = box.current?.firstElementChild as HTMLElement | null;
      // A chip taken away with its panel open leaves the panel where it is until it closes.
      if (!button?.isConnected || !panel) return;
      const next = besideButton(button.getBoundingClientRect(), { width: panel.offsetWidth, height: panel.scrollHeight }, windowSize(), align);
      setSpot((was) => (was && was.left === next.left && was.top === next.top && was.maxHeight === next.maxHeight ? was : next));
    };
    const moved = (event: Event) => {
      if (event.type !== "scroll" || !box.current?.contains(event.target as Node)) place();
    };
    place();
    const grown = new ResizeObserver(place);
    if (box.current?.firstElementChild) grown.observe(box.current.firstElementChild);
    window.addEventListener("resize", moved);
    window.addEventListener("scroll", moved, true);
    return () => {
      grown.disconnect();
      window.removeEventListener("resize", moved);
      window.removeEventListener("scroll", moved, true);
    };
  }, [anchor, align]);
  return createPortal(
    // Out of sight until it is placed, but not hidden: what is hidden cannot take the focus.
    <div ref={box} className="fixed z-(--z-popover)" style={spot ? { left: spot.left, top: spot.top } : { left: 0, top: 0, opacity: 0 }}>
      <Popup label={label} anchor={anchor} onClose={onClose} className={`kasten-bar-panel ${className}`} style={{ "--room": `${spot?.maxHeight ?? 480}px` } as CSSProperties}>
        {children}
      </Popup>
    </div>,
    document.body,
  );
}
