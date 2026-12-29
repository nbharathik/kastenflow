// The header of a section of the sidebar's tree: the arrow that folds it, its
// name, which opens the page of all that is in it, "•••" as on every row, and
// the "+" that makes one, which is always there.

import { memo } from "react";

import { keyTitle } from "../../features/shortcuts/store";
import { IconButton } from "../../ui/Button";
import { Icon } from "../../ui/Icon";
import { useRowState } from "../../ui/Row";
import { useRowList } from "../../ui/RowList";
import { useActive } from "../NavRow";
import { MAKES, SECTION_VIEW, type SectionId } from "./sections";

interface Props {
  id: SectionId;
  head: string;
  folded: boolean;
  menuOpen: boolean;
}

export const SectionHead = memo(function SectionHead({ id, head, folded, menuOpen }: Props) {
  const { current } = useRowState(head);
  const keys = useRowList()?.keys;
  const page = SECTION_VIEW[id];
  const open = useActive(page ?? "");
  const makes = MAKES[id];
  return (
    <div
      id={keys?.domId(head)}
      role="treeitem"
      aria-label={id}
      aria-level={1}
      aria-expanded={!folded}
      aria-current={page && open ? "page" : undefined}
      data-row={head}
      data-flip={head}
      data-sticky=""
      data-current={current ? "" : undefined}
      data-folded={folded ? "" : undefined}
      className="ui-row side-row side-head"
    >
      {/* Its place is before the name, where every tree has it. The keys have → and ← for it. */}
      <span className="side-fold" data-do="fold" aria-hidden="true">
        <Icon name="chevron" className="side-chevron size-3" />
      </span>
      <span className="side-head-name">{id}</span>
      <span className="ui-row-actions side-actions">
        <button type="button" data-do="menu" aria-label={`More for ${id}`} aria-haspopup="menu" aria-expanded={menuOpen} className="ui-icon-btn is-sm">
          <Icon name="more" className="size-4" />
        </button>
      </span>
      {makes && <IconButton icon="plus" size="sm" label={makes.label} title={makes.command && keyTitle(makes.label, makes.command)} className="side-add" data-do="new" />}
    </div>
  );
});
