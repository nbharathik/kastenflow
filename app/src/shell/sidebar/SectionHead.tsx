// The header of a section of the sidebar's tree: the arrow that folds it, its
// name, which opens the page of all that is in it, and its small buttons. The "+" of Projects and of Pages is always there;
// the rest come under the pointer and on the keyboard's row.

import { memo } from "react";

import { keyTitle } from "../../features/shortcuts/store";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { useActive } from "../NavRow";
import { SECTION_VIEW, type SectionId } from "./sections";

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
  const page = SECTION_VIEW[id];
  const open = useActive(page?.view ?? "");
  const makes = MAKES[id];
  return (
    <div
      id={keys?.domId(head)}
      role="treeitem"
      aria-label={id}
      aria-level={1}
      aria-expanded={!folded}
      aria-current={page && open ? "page" : undefined}
      title={page ? `Open ${page.label}` : undefined}
      data-row={head}
      data-flip={head}
      data-sticky=""
      data-current={current ? "" : undefined}
      data-folded={folded ? "" : undefined}
      className="ui-row side-row side-head"
    >
      {/* Its place is before the name, where every tree has it. The keys have → and ← for it. */}
      <span className="side-head-fold" data-do="fold" aria-hidden="true" title={folded ? "Show" : "Fold away"}>
        <Icon name="chevron" className="side-chevron size-3" />
      </span>
      <span className="side-head-name">{id}</span>
      <span className="flex-1" />
      {first && (
        <span className="ui-row-actions side-actions">
          <IconButton icon="filter" size="sm" label="Filter pages" title="Filter pages (/)" data-do="filter" />
        </span>
      )}
      {makes && <IconButton icon="plus" size="sm" label={makes.label} title={makes.command && keyTitle(makes.label, makes.command)} className={`side-add ${id === "Studios" ? "is-quiet" : ""}`} data-do="new" />}
    </div>
  );
});
