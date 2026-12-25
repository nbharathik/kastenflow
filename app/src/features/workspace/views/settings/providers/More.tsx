// What most people never need to see in a form, folded away. Whether it is
// open is the form's to say: it opens it when something inside needs a look.

import { useId, type ReactNode } from "react";

import { Icon } from "../../../../../ui/Icon";

export function More({ open, onToggle, children }: { open: boolean; onToggle(open: boolean): void; children: ReactNode }) {
  const body = useId();
  return (
    <div>
      <button type="button" className="ui-disclosure-head" aria-expanded={open} aria-controls={open ? body : undefined} onClick={() => onToggle(!open)}>
        <Icon name="chevron" className="ui-disclosure-chevron size-3.5" />
        More
      </button>
      {open && (
        <div id={body} className="grid gap-3 pt-2 @lg:grid-cols-2">
          {children}
        </div>
      )}
    </div>
  );
}
