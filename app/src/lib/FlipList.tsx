// A box whose keyed children (`data-flip`) slide into place when `order`
// changes: for lists that are not already inside a box of their own. A
// RowList does this by itself.

import { useRef, type ReactNode } from "react";

import { useFlip } from "./flip";

export function FlipList({ order, still, className, children }: { order: unknown; still?: boolean; className?: string; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFlip(box, order, still);
  return (
    <div ref={box} className={className}>
      {children}
    </div>
  );
}
