// A part of a Home card that opens in place: what is under it slides once
// (lib/fold-glide.ts). Shut, it is not drawn, so the rows in it are neither
// read out nor reached with Tab.

import { type ReactNode } from "react";

import { FoldBox } from "../../lib/FoldBox";

export function Fold({ open, id, children }: { open: boolean; id?: string; children: ReactNode }) {
  return (
    <FoldBox open={open} head="box" id={id} className="kasten-fold" data-open={open ? "true" : "false"} aria-hidden={open ? undefined : true} inert={!open}>
      <div data-fold-body="" hidden={!open}>
        {children}
      </div>
    </FoldBox>
  );
}

/** The button that opens a `Fold`: "+3 more", or "Show fewer" once open. */
export function FoldToggle({ open, label, controls, onToggle }: { open: boolean; label: string; controls?: string; onToggle(): void }) {
  return (
    <button type="button" className="kasten-dash-more" aria-expanded={open} aria-controls={controls} onClick={onToggle}>
      {open ? "Show fewer" : label}
    </button>
  );
}
