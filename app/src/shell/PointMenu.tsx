import type { RefObject } from "react";

import { byKeyboard } from "../ui/last-input";
import { FloatingMenu } from "./FloatingMenu";
import type { MenuEntry } from "./menu-types";

interface Props {
  /** Where the menu opens: the pointer, or the corner of a button. */
  x: number;
  y: number;
  label: string;
  items: MenuEntry[];
  onClose: () => void;
  /** The button that opened it, whose clicks are left to it. */
  anchor?: RefObject<HTMLElement | null>;
}

/** A menu of actions at a point, over everything else (a center peek
 * included): from a right-click, the context-menu key or a small button. */
export function PointMenu({ x, y, label, items, onClose, anchor }: Props) {
  return <FloatingMenu key={`${x},${y}`} label={label} items={items} at={{ x, y }} anchor={anchor} firstFocused={byKeyboard()} onClose={onClose} />;
}
