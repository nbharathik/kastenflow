// What the hub says when there is nothing to list: one sentence and one way on.

import { Button } from "../../../ui/Button";
import { Icon } from "../../../ui/Icon";
import { EmptyState } from "../../../ui/States";

export type EmptyKind = "none" | "archived" | "matches" | "error";

interface Props {
  kind: EmptyKind;
  /** Why the projects could not be read, for `error`. */
  error?: string | null;
  /** For `matches`: how many filters are on, and what is searched for. */
  filters?: number;
  searched?: string;
  onNew(): void;
  onClear(): void;
  onRetry(): void;
}

export function HubEmpty({ kind, error, filters = 0, searched = "", onNew, onClear, onRetry }: Props) {
  if (kind === "none") {
    return (
      <div className="kasten-hub-empty" role="status">
        <span className="kasten-hub-empty-mark" aria-hidden="true">
          <Icon name="project" className="size-7" />
        </span>
        <h2>No projects yet</h2>
        <p>A project keeps the pages, whiteboards and decks of one piece of work together, with a status you can see at a glance.</p>
        <Button tone="primary" icon="plus" onClick={onNew}>
          Create your first project
        </Button>
      </div>
    );
  }
  if (kind === "error") {
    return (
      <div className="kasten-hub-empty" role="alert">
        <h2>The projects could not be read</h2>
        <p>{error}</p>
        <Button onClick={onRetry}>Try again</Button>
      </div>
    );
  }
  if (kind === "archived") return <EmptyState icon="archive" title="No project is archived" action={{ label: "Show the projects", run: onClear }} />;
  const on = filters === 1 ? "the filter that is on" : `the ${filters} filters that are on`;
  const title = filters === 0 ? `No project matches “${searched}”` : searched ? `No project matches “${searched}” and ${on}` : `No project matches ${on}`;
  return <EmptyState icon={filters > 0 ? "filter" : "search"} title={title} action={{ label: filters === 0 ? "Clear search" : searched ? "Clear search and filters" : filters === 1 ? "Clear filter" : "Clear filters", run: onClear }} />;
}
