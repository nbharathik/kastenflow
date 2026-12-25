import type { ReactNode } from "react";

import type { Span } from "../../../../lib/vault/search-types";

/** `text` with the typed letters marked. */
export function Marked({ text, marks }: { text: string; marks?: readonly Span[] }) {
  if (!marks || marks.length === 0) return text;
  const out: ReactNode[] = [];
  let done = 0;
  for (const [from, to] of marks) {
    if (from < done || to <= from) continue;
    out.push(text.slice(done, from), <mark key={from}>{text.slice(from, to)}</mark>);
    done = to;
  }
  return [...out, text.slice(done)];
}
