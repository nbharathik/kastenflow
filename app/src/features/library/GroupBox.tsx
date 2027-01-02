// A group of the Library's cards or rows with its heading. A heading that is
// pressed stays where it is as its cards go.

import { createElement, useRef, type ReactNode } from "react";

import { useFold } from "../../lib/fold";

export function GroupBox({ as = "div", open, label, children }: { as?: "div" | "tbody"; open: boolean; label?: string | undefined; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useFold(box, open);
  return createElement(as, { ref: box, role: "rowgroup", "aria-label": label }, children);
}
