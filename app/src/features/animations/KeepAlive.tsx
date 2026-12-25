// The choice in the export of a web page to keep its animations alive. It is off until somebody ticks it, and there only for a page
// that shows one.

import { hasAnimation } from "./export";

interface KeepAliveProps {
  /** The page's Markdown. */
  markdown: string;
  checked: boolean;
  onChange: (alive: boolean) => void;
}

export function KeepAlive({ markdown, checked, onChange }: KeepAliveProps) {
  if (!hasAnimation(markdown)) return null;
  return (
    <label className="flex items-start gap-2 text-13">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--color-accent)]" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span>
        Keep animations alive
        <small className="block text-12 text-muted">Their programs and numbers go along.</small>
      </span>
    </label>
  );
}
