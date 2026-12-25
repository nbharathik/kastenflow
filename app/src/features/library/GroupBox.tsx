// A group of the Library's cards or rows with its heading. A heading that is
// pressed stays where it is as its cards go; what is under it slides by the
// list (ui/RowList.tsx).

import { createElement, useRef, type ReactNode } from "react";

import { useFoldGlide } from "../../lib/fold-glide";

export function GroupBox({ as = "div", open, label, children }: { as?: "div" | "tbody"; open: boolean; label?: string | undefined; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  useFoldGlide(box, open, { only: "hold" });
  return createElement(as, { ref: box, role: "rowgroup", "aria-label": label }, children);
}
