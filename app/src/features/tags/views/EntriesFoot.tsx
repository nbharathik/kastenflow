// What stands under a view that does not show all its entries: a button for
// the next ones, and how many there are, which opens the numbers to choose
// from.

import "./entries.css";

import type { TagView } from "../../../lib/vault/types";
import { Menu, type MenuEntry } from "../../../shell/Menu";
import { Icon } from "../../../ui/Icon";
import { LIMITS, limitOf, withLimit, type Count, type Entries } from "./entries";

/** What the number counts: a timeline's pages stand several to a row. */
export const limitLabel = (view: TagView): string => (view.type === "timeline" ? "Rows shown" : "Entries shown");

/** The numbers to choose from, for the bar's "More" and for the foot. */
export function limitItems(view: TagView, inPage: boolean, onChange: (next: TagView) => void): MenuEntry[] {
  const now = limitOf(view, inPage);
  // A number written by hand is there too.
  const numbers = now === null || (LIMITS as readonly number[]).includes(now) ? [...LIMITS] : [...LIMITS, now].sort((a, b) => a - b);
  return [...numbers, null].map((limit) => ({ id: String(limit ?? "all"), label: limit === null ? "All" : limit.toLocaleString(), checked: limit === now, onSelect: () => onChange(withLimit(view, inPage, limit)) }));
}

interface FootProps {
  entries: Entries;
  /** Of what the view has open. */
  count: Count;
  view: TagView;
  inPage?: boolean;
  onChange(next: TagView): void;
}

export function EntriesFoot({ entries, count: { total, left }, view, inPage = false, onChange }: FootProps) {
  if (left === 0 && !entries.grown) return null;
  const count = `${(total - left).toLocaleString()} of ${total.toLocaleString()}`;
  return (
    <div className="kasten-entries" role="group" aria-label={limitLabel(view)}>
      <button
        type="button"
        className="kasten-entries-more"
        // A press keeps the keys where they are, such as on a table's cell.
        onMouseDown={(event) => event.preventDefault()}
        onClick={left > 0 ? entries.more : entries.fewer}
      >
        <Icon name={left > 0 ? "chevron-down" : "chevron-up"} className="size-4" />
        {left > 0 ? "Show more" : "Show fewer"}
      </button>
      <Menu label={`${count} shown. Choose how many`} align="left" buttonClass="kasten-entries-count" items={[{ heading: limitLabel(view) }, ...limitItems(view, inPage, onChange)]}>
        {count}
      </Menu>
    </div>
  );
}
