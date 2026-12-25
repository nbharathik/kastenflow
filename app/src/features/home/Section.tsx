// One part of Home: its name, a quiet count, one action at the right and what
// it lists. No box and no line round it. An empty part is not drawn at all.

import type { MouseEvent, ReactNode, Ref } from "react";

interface SectionProps {
  name: string;
  /** How many there are in all, where that says something. */
  count?: number | string | undefined;
  /** One button (`SectionAction`), shown with the pointer or the keys in the part, always on a touch screen. */
  action?: ReactNode;
  /** For the order that waits while the hand is in the part (lib/calm-order.ts). */
  section?: Ref<HTMLElement>;
  children: ReactNode;
}

export function Section({ name, count, action, section, children }: SectionProps) {
  return (
    <section ref={section} className="kasten-part" aria-label={name}>
      <header className="kasten-part-head">
        <h2>{name}</h2>
        {count !== undefined && count !== 0 && <span className="kasten-part-count">{count}</span>}
        {action}
      </header>
      {children}
    </section>
  );
}

export function SectionAction({ children, onClick, title }: { children: ReactNode; onClick(event: MouseEvent): void; title?: string }) {
  return (
    <button type="button" className="kasten-part-action" title={title} data-side="" onClick={onClick}>
      {children}
    </button>
  );
}

/** A part whose list could not be read says so in one line; what it showed before stays under it. */
export function SectionFailed({ what, onRetry }: { what: string; onRetry(): void }) {
  return (
    <p role="alert" className="kasten-part-failed">
      {what}{" "}
      <button type="button" className="kasten-dash-link" onClick={onRetry}>
        Try again
      </button>
    </p>
  );
}
