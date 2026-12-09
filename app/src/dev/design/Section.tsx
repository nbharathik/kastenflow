import type { ReactNode } from "react";

/** One titled part of the design page, with its one-line note. */
export function Section({ id, title, note, children }: { id: string; title: string; note: string; children: ReactNode }) {
  return (
    <section id={id} className="design-section" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      <p>{note}</p>
      {children}
    </section>
  );
}

/** A name with its value, the way every token is listed. */
export function Cell({ name, value, lead }: { name: string; value?: string; lead?: ReactNode }) {
  return (
    <div className="design-cell">
      {lead}
      <div>
        <div className="design-name" title={name}>
          {name}
        </div>
        {value !== undefined && (
          <div className="design-value" title={value}>
            {value || "(empty)"}
          </div>
        )}
      </div>
    </div>
  );
}
