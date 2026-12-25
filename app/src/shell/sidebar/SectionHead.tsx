// The header of a section of the sidebar's tree: its name, which folds it,
// and its small buttons. The "+" of Projects and of Pages is always there;
// the rest come under the pointer and on the keyboard's row.

import { memo } from "react";

import { keyTitle } from "../../features/shortcuts/store";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { useActive } from "../NavRow";
import type { SectionId } from "./sections";

/** What the "+" of a section makes; the others have none. */
const MAKES: Partial<Record<SectionId, { label: string; command?: string }>> = {
  Projects: { label: "New project", command: "new-project" },
  Pages: { label: "New page", command: "new-page" },
  Studios: { label: "New Studio" },
};

interface Props {
  id: SectionId;
  head: string;
  folded: boolean;
  /** The first section also has the button that filters them all. */
  first: boolean;
}

export const SectionHead = memo(function SectionHead({ id, head, folded, first }: Props) {
  const { current } = useRowState(head);
  const keys = useRowList()?.keys;
  const hub = useActive("projects");
  const makes = MAKES[id];
  return (
    <div
      id={keys?.domId(head)}
      role="treeitem"
      aria-label={id}
      aria-level={1}
      aria-expanded={!folded}
      data-row={head}
      data-flip={head}
      data-sticky=""
      data-current={current ? "" : undefined}
      data-folded={folded ? "" : undefined}
      className="ui-row side-row side-head"
    >
      <span className="side-head-name">{id}</span>
      <Icon name="chevron" className="side-chevron side-head-chevron size-3" />
      <span className="flex-1" />
      {(first || id === "Projects") && (
        <span className="ui-row-actions side-actions">
          {first && <IconButton icon="filter" size="sm" label="Filter pages" title="Filter pages (/)" data-do="filter" />}
          {id === "Projects" && <IconButton icon="gallery" size="sm" label="All projects" title={keyTitle("All projects", "projects")} aria-current={hub ? "page" : undefined} data-do="hub" />}
        </span>
      )}
      {makes && <IconButton icon="plus" size="sm" label={makes.label} title={makes.command && keyTitle(makes.label, makes.command)} className={`side-add ${id === "Studios" ? "is-quiet" : ""}`} data-do="new" />}
    </div>
  );
});
