// What the hub says when there is nothing to list: one sentence and one way on.

import { Button } from "../../../ui/Button";
import { EmptyState } from "../../../ui/States";

export type EmptyKind = "none" | "archived" | "matches" | "error";

interface Props {
  kind: EmptyKind;
  /** Why the projects could not be read, for `error`. */
  error?: string | null;
  onNew(): void;
  onClear(): void;
  onRetry(): void;
}

export function HubEmpty({ kind, error, onNew, onClear, onRetry }: Props) {
  if (kind === "none") {
    return <EmptyState icon="project" title="No projects yet. A project keeps the pages, whiteboards and decks of one piece of work together." action={{ label: "Create your first project", run: onNew }} />;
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
  return (
    <div className="kasten-hub-empty is-small" role="status">
      <p>{kind === "archived" ? "No project is archived." : "No project matches."}</p>
      <Button onClick={onClear}>{kind === "archived" ? "Show the projects" : "Clear filters"}</Button>
    </div>
  );
}
