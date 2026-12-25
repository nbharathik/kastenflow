// A labelled field of the provider form: its hint stands after the label, so
// the field's name stays short, and is read with it.

import { useId, type ReactNode } from "react";

interface Props {
  label: string;
  hint?: ReactNode;
  /** At the end of the label's line, such as a link. */
  aside?: ReactNode;
  children(ids: { id: string; "aria-describedby": string | undefined }): ReactNode;
}

export function Field({ label, hint, aside, children }: Props) {
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-13 font-medium text-muted">
          {label}
        </label>
        {aside}
      </div>
      {children({ id, "aria-describedby": hint ? `${id}-hint` : undefined })}
      {hint && (
        <div id={`${id}-hint`} className="text-12 text-muted">
          {hint}
        </div>
      )}
    </div>
  );
}

/** A quiet link that does something here or opens a page in the browser. */
export function LinkButton({ label, disabled, onClick, children }: { label?: string; disabled?: boolean; onClick(): void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} className="shrink-0 rounded-sm text-12 text-accent underline-offset-2 hover:underline disabled:opacity-50" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}
