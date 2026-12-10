// The one frame for a view: a width (page, view, wide or full), a 24px top
// edge and the side gutter (16px under 640px).

import "./kit.css";

import type { ReactNode } from "react";

export type FrameWidth = "page" | "view" | "wide" | "full";

export function ViewFrame({ width = "view", className = "", children }: { width?: FrameWidth; className?: string; children: ReactNode }) {
  return <div className={`ui-frame is-${width} ${className}`}>{children}</div>;
}
