// The view without its filters.

import type { TagView } from "../../../lib/vault/types";

export function withoutFilters(view: TagView): TagView {
  const next = { ...view };
  delete next.filter;
  delete next.filter_mode;
  return next;
}
