// One page in a gallery: its cover or its first lines where the view shows
// them, its title with its icon, and the properties the view shows, a quiet
// line each. The card is one of the list's rows, so the keys, the picks and
// the menu are the list's.

import { memo } from "react";

import { resolveLink } from "../../../../lib/vault/assets";
import { fileUrl } from "../../../../lib/vault/file-url";
import { isDoneIn } from "../../../../lib/done";
import type { NoteMeta } from "../../../../lib/vault/types";
import { Icon } from "../../../../ui/Icon";
import { IconOrEmoji } from "../../../../ui/IconOrEmoji";
import { tipIfCut, useRowState } from "../../../../ui/Row";
import { useListState, type ListKeys } from "../../../../ui/useListKeys";
import { coverBackground } from "../../../pages/page/covers";
import { iconOf, titleOf } from "../../../workspace/names";
import { useParentTitle } from "../../sub-items";
import { PageActionsButtons } from "../list/PageRow";
import type { RowApi } from "../list/use-page-list";
import type { CardPreview, ShownDef } from "../shown";
import { hasValue, ValueText } from "../value-text";
import type { CardShape } from "./sizes";

interface Props {
  note: NoteMeta;
  defs: readonly ShownDef[];
  api: RowApi;
  keys: ListKeys;
  preview: CardPreview;
  shape: CardShape;
}

/** A cover as the card's background: a colour, or a picture kept in the vault. */
const coverOf = (note: NoteMeta): string | null =>
  note.cover
    ? coverBackground(note.cover, (src) => {
        const path = resolveLink(note.path, src);
        return (path && fileUrl(path)) || src;
      })
    : null;

export const PageCard = memo(function PageCard({ note, defs, api, keys, preview, shape }: Props) {
  const { path } = note;
  const { current, picked } = useRowState(path);
  const open = useListState(keys, (s) => s.peek === path);
  const parent = useParentTitle(note);
  const title = titleOf(note);
  const cover = preview === "cover" && shape.top > 0 ? coverOf(note) : null;
  return (
    <div
      id={keys.domId(path)}
      data-row={path}
      data-card=""
      data-flip={path}
      role="row"
      aria-selected={picked}
      aria-current={open ? "true" : undefined}
      data-current={current ? "" : undefined}
      data-picked={picked ? "" : undefined}
      data-open={open ? "" : undefined}
      data-done={isDoneIn(note.props) ? "" : undefined}
      draggable
      className="kasten-card"
      onPointerEnter={tipIfCut}
    >
      <span role="gridcell" className="kasten-card-pick" data-pick="">
        <span role="checkbox" aria-checked={picked} aria-label={`Pick ${title}`} className="ui-row-check">
          <Icon name="check" className="size-3" strokeWidth={3} />
        </span>
      </span>
      <span role="gridcell" className="kasten-card-main">
        {cover && <span aria-hidden="true" className="kasten-card-cover" style={{ height: shape.top, background: cover }} />}
        {preview === "text" && (
          <span className="kasten-card-text" style={{ height: shape.top }}>
            <span style={{ WebkitLineClamp: shape.lines }}>{note.excerpt}</span>
          </span>
        )}
        <span className="kasten-card-body">
          <span className="kasten-card-title" data-cuts="">
            <span className="kasten-card-icon">
              <IconOrEmoji icon={iconOf(note)} />
            </span>
            {title}
          </span>
          {parent && (
            <span className="kasten-value" title={`A sub-item of ${parent}`}>
              <span aria-hidden="true">↳ </span>
              <span className="sr-only">Sub-item of </span>
              {parent}
            </span>
          )}
          {defs
            .filter((def) => hasValue(note, def))
            .map((def) => (
              <ValueText key={def.key} note={note} def={def} />
            ))}
        </span>
      </span>
      <span role="gridcell" className="kasten-card-actions">
        <PageActionsButtons path={path} title={title} api={api} />
      </span>
    </div>
  );
});
