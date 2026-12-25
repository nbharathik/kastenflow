// What a view shows when its filters or the search leave nothing: that this
// is why, and the way out.

import "./bar.css";

import { Button } from "../../../ui/Button";
import { EmptyState } from "../../../ui/States";

interface Props {
  onClear(): void;
  /** One line over a view that still has something to show, such as a table's columns. */
  line?: boolean;
}

export function FilteredEmpty({ onClear, line = false }: Props) {
  if (!line) return <EmptyState icon="filter" title="No page matches" action={{ label: "Clear filters", run: onClear }} />;
  return (
    <p className="kasten-bar-nothing" role="status">
      <span>No page matches</span>
      <Button size="sm" onClick={onClear}>
        Clear filters
      </Button>
    </p>
  );
}
